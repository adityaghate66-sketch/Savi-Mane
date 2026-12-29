const { HttpError } = require('../utils/httpError');
const {
  mapUserRow,
  mapAddressRow,
  mapTicketRow,
} = require('../models/mappers');
const { isValidUuid } = require('./validators');

async function withTransaction(dbPool, work) {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Inserts the user row keyed by verified Firebase UID if it does not exist.
 * Never overwrites an existing non-empty display_name with an empty token name.
 */
async function insertUserIfNotExists(client, auth) {
  const displayName = auth.name ? String(auth.name).trim().slice(0, 80) : '';
  const inserted = await client.query(
    `INSERT INTO users (firebase_uid, display_name, email, phone_e164)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (firebase_uid) DO NOTHING
     RETURNING *`,
    [auth.uid, displayName, auth.email || null, auth.phoneNumber || null]
  );
  if (inserted.rows.length > 0) {
    return { row: inserted.rows[0], created: true };
  }

  const existing = await client.query(
    `UPDATE users
     SET display_name = CASE WHEN users.display_name = '' AND $2 <> '' THEN $2 ELSE users.display_name END,
         phone_e164 = COALESCE(users.phone_e164, $3),
         email = COALESCE(users.email, $4),
         updated_at = NOW()
     WHERE firebase_uid = $1
     RETURNING *`,
    [auth.uid, displayName, auth.phoneNumber || null, auth.email || null]
  );
  return { row: existing.rows[0], created: false };
}

async function ensureUserRow(client, auth) {
  const { row } = await insertUserIfNotExists(client, auth);
  return row;
}

async function readSnapshot(client, uid) {
  const userResult = await client.query(
    'SELECT * FROM users WHERE firebase_uid = $1',
    [uid]
  );
  const addressResult = await client.query(
    'SELECT * FROM addresses WHERE user_id = $1 ORDER BY created_at ASC, id ASC',
    [uid]
  );
  const favResult = await client.query(
    'SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY created_at ASC',
    [uid]
  );
  const ticketResult = await client.query(
    'SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100',
    [uid]
  );

  return {
    user: mapUserRow(userResult.rows[0]),
    addresses: addressResult.rows.map(mapAddressRow),
    favorites: favResult.rows.map((r) => r.food_id),
    supportTickets: ticketResult.rows.map(mapTicketRow),
  };
}

async function getAccount(dbPool, auth) {
  return withTransaction(dbPool, async (client) => {
    const { created } = await insertUserIfNotExists(client, auth);
    const snapshot = await readSnapshot(client, auth.uid);
    return { ...snapshot, isNewUser: created };
  });
}

/**
 * Called once right after Firebase login.
 * - First-ever login for this UID (`created === true`): merges guest device
 *   preferences and favorites into the new Postgres row.
 * - Returning user: pulls authoritative server state (never overwrites it).
 */
async function bootstrapAccount(dbPool, auth, mergeInput) {
  return withTransaction(dbPool, async (client) => {
    const { row, created } = await insertUserIfNotExists(client, auth);

    if (created) {
      const nextPref = mergeInput.foodPreference || row.food_preference;
      const nextCuisine = mergeInput.cuisine || row.cuisine;
      const nextName = row.display_name || mergeInput.displayName || '';
      await client.query(
        `UPDATE users
         SET food_preference = $2, cuisine = $3, display_name = $4, updated_at = NOW()
         WHERE firebase_uid = $1`,
        [auth.uid, nextPref, nextCuisine, nextName]
      );

      if (mergeInput.favorites.length > 0) {
        await client.query(
          `INSERT INTO favorites (user_id, food_id)
           SELECT $1, id FROM food_items
           WHERE id = ANY($2::text[]) AND is_active = TRUE
           ON CONFLICT (user_id, food_id) DO NOTHING`,
          [auth.uid, mergeInput.favorites]
        );
      }
    }

    const snapshot = await readSnapshot(client, auth.uid);
    return { ...snapshot, isNewUser: created };
  });
}

async function updateProfile(dbPool, auth, patch) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    const keys = Object.keys(patch);
    if (keys.length > 0) {
      const setClause = keys
        .map((key, idx) => `${key} = $${idx + 2}`)
        .join(', ');
      const values = keys.map((key) => patch[key]);
      await client.query(
        `UPDATE users SET ${setClause}, updated_at = NOW() WHERE firebase_uid = $1`,
        [auth.uid, ...values]
      );
    }
    const result = await client.query(
      'SELECT * FROM users WHERE firebase_uid = $1',
      [auth.uid]
    );
    return mapUserRow(result.rows[0]);
  });
}

async function listAddresses(client, uid) {
  const { rows } = await client.query(
    'SELECT * FROM addresses WHERE user_id = $1 ORDER BY created_at ASC, id ASC',
    [uid]
  );
  return rows.map(mapAddressRow);
}

async function requireOwnedAddress(client, uid, addressId) {
  // Reject malformed UUIDs with 404 before Postgres can raise 22P02 (500 error).
  if (!isValidUuid(addressId)) {
    throw new HttpError(404, 'ADDRESS_NOT_FOUND', 'Address not found.');
  }
  const { rows } = await client.query(
    'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
    [addressId, uid]
  );
  if (rows.length === 0) {
    // Return 404 (never 403) so another user's address existence is not leaked.
    throw new HttpError(404, 'ADDRESS_NOT_FOUND', 'Address not found.');
  }
  return rows[0];
}

async function listUserAddresses(dbPool, auth) {
  await ensureUserInDb(dbPool, auth);
  return listAddresses(dbPool, auth.uid);
}

async function ensureUserInDb(dbPool, auth) {
  await withTransaction(dbPool, (client) => ensureUserRow(client, auth));
}

async function createAddress(dbPool, auth, input) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    const countResult = await client.query(
      'SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1',
      [auth.uid]
    );
    const isFirst = Number(countResult.rows[0].count) === 0;
    const makeDefault = isFirst || input.is_default === true;

    if (makeDefault) {
      await client.query(
        'UPDATE addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE',
        [auth.uid]
      );
    }

    const { rows } = await client.query(
      `INSERT INTO addresses (user_id, label, line1, line2, city, pincode, landmark, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        auth.uid,
        input.label,
        input.line1,
        input.line2 || '',
        input.city,
        input.pincode,
        input.landmark || '',
        makeDefault,
      ]
    );

    const createdRow = rows[0];
    if (makeDefault) {
      await client.query(
        'UPDATE users SET selected_address_id = $2, updated_at = NOW() WHERE firebase_uid = $1',
        [auth.uid, createdRow.id]
      );
    } else {
      const userResult = await client.query(
        'SELECT selected_address_id FROM users WHERE firebase_uid = $1',
        [auth.uid]
      );
      if (!userResult.rows[0].selected_address_id) {
        await client.query(
          'UPDATE users SET selected_address_id = $2 WHERE firebase_uid = $1',
          [auth.uid, createdRow.id]
        );
      }
    }

    const snapshot = await readSnapshot(client, auth.uid);
    return {
      address: mapAddressRow(createdRow),
      addresses: snapshot.addresses,
      selectedAddressId: snapshot.user.selectedAddressId,
    };
  });
}

async function updateAddress(dbPool, auth, addressId, input) {
  return withTransaction(dbPool, async (client) => {
    const existing = await requireOwnedAddress(client, auth.uid, addressId);
    const makeDefault = input.is_default === true;
    if (makeDefault) {
      await client.query(
        'UPDATE addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE AND id <> $2',
        [auth.uid, addressId]
      );
    }

    const next = {
      label: input.label !== undefined ? input.label : existing.label,
      line1: input.line1 !== undefined ? input.line1 : existing.line1,
      line2: input.line2 !== undefined ? input.line2 : existing.line2,
      city: input.city !== undefined ? input.city : existing.city,
      pincode: input.pincode !== undefined ? input.pincode : existing.pincode,
      landmark: input.landmark !== undefined ? input.landmark : existing.landmark,
      is_default: makeDefault ? true : input.is_default === false ? false : existing.is_default,
    };

    const { rows } = await client.query(
      `UPDATE addresses
       SET label = $3, line1 = $4, line2 = $5, city = $6, pincode = $7, landmark = $8,
           is_default = $9, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [
        addressId,
        auth.uid,
        next.label,
        next.line1,
        next.line2,
        next.city,
        next.pincode,
        next.landmark,
        next.is_default,
      ]
    );

    if (makeDefault) {
      await client.query(
        'UPDATE users SET selected_address_id = $2, updated_at = NOW() WHERE firebase_uid = $1',
        [auth.uid, addressId]
      );
    }

    const snapshot = await readSnapshot(client, auth.uid);
    return {
      address: mapAddressRow(rows[0]),
      addresses: snapshot.addresses,
      selectedAddressId: snapshot.user.selectedAddressId,
    };
  });
}

async function deleteAddress(dbPool, auth, addressId) {
  return withTransaction(dbPool, async (client) => {
    const existing = await requireOwnedAddress(client, auth.uid, addressId);
    await client.query(
      'DELETE FROM addresses WHERE id = $1 AND user_id = $2',
      [addressId, auth.uid]
    );

    const remainingResult = await client.query(
      'SELECT * FROM addresses WHERE user_id = $1 ORDER BY created_at ASC, id ASC',
      [auth.uid]
    );
    const remaining = remainingResult.rows;

    // If we removed the default (or selected) address, promote the next one.
    if (existing.is_default || remaining.length > 0) {
      const currentUser = await client.query(
        'SELECT selected_address_id FROM users WHERE firebase_uid = $1',
        [auth.uid]
      );
      const stillSelected = remaining.some(
        (r) => r.id === currentUser.rows[0].selected_address_id
      );
      if (existing.is_default || !stillSelected) {
        if (remaining.length > 0) {
          await client.query(
            'UPDATE addresses SET is_default = TRUE WHERE id = $1',
            [remaining[0].id]
          );
          await client.query(
            'UPDATE users SET selected_address_id = $2 WHERE firebase_uid = $1',
            [auth.uid, remaining[0].id]
          );
        } else {
          await client.query(
            'UPDATE users SET selected_address_id = NULL WHERE firebase_uid = $1',
            [auth.uid]
          );
        }
      }
    }

    const snapshot = await readSnapshot(client, auth.uid);
    return {
      deletedId: addressId,
      addresses: snapshot.addresses,
      selectedAddressId: snapshot.user.selectedAddressId,
    };
  });
}

async function selectAddress(dbPool, auth, addressId) {
  return withTransaction(dbPool, async (client) => {
    await requireOwnedAddress(client, auth.uid, addressId);
    await client.query(
      'UPDATE addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE AND id <> $2',
      [auth.uid, addressId]
    );
    await client.query(
      'UPDATE addresses SET is_default = TRUE, updated_at = NOW() WHERE id = $1 AND user_id = $2',
      [addressId, auth.uid]
    );
    await client.query(
      'UPDATE users SET selected_address_id = $2, updated_at = NOW() WHERE firebase_uid = $1',
      [auth.uid, addressId]
    );
    const snapshot = await readSnapshot(client, auth.uid);
    return {
      addresses: snapshot.addresses,
      selectedAddressId: snapshot.user.selectedAddressId,
    };
  });
}

async function listFavoriteIds(dbPool, auth) {
  await ensureUserInDb(dbPool, auth);
  const { rows } = await dbPool.query(
    'SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY created_at ASC',
    [auth.uid]
  );
  return rows.map((r) => r.food_id);
}

async function addFavorite(dbPool, auth, foodId) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    const food = await client.query(
      'SELECT id FROM food_items WHERE id = $1 AND is_active = TRUE',
      [foodId]
    );
    if (food.rows.length === 0) {
      throw new HttpError(404, 'FOOD_NOT_FOUND', 'Dish not found or unavailable.');
    }
    await client.query(
      `INSERT INTO favorites (user_id, food_id) VALUES ($1, $2)
       ON CONFLICT (user_id, food_id) DO NOTHING`,
      [auth.uid, foodId]
    );
    const { rows } = await client.query(
      'SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY created_at ASC',
      [auth.uid]
    );
    return rows.map((r) => r.food_id);
  });
}

async function removeFavorite(dbPool, auth, foodId) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    await client.query(
      'DELETE FROM favorites WHERE user_id = $1 AND food_id = $2',
      [auth.uid, foodId]
    );
    const { rows } = await client.query(
      'SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY created_at ASC',
      [auth.uid]
    );
    return rows.map((r) => r.food_id);
  });
}

async function mergeFavorites(dbPool, auth, foodIds) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    const uniqueIds = [...new Set((foodIds || []).filter((id) => typeof id === 'string'))].slice(0, 300);
    if (uniqueIds.length > 0) {
      await client.query(
        `INSERT INTO favorites (user_id, food_id)
         SELECT $1, id FROM food_items WHERE id = ANY($2::text[]) AND is_active = TRUE
         ON CONFLICT (user_id, food_id) DO NOTHING`,
        [auth.uid, uniqueIds]
      );
    }
    const { rows } = await client.query(
      'SELECT food_id FROM favorites WHERE user_id = $1 ORDER BY created_at ASC',
      [auth.uid]
    );
    return rows.map((r) => r.food_id);
  });
}

async function listSupportTickets(dbPool, auth) {
  await ensureUserInDb(dbPool, auth);
  const { rows } = await dbPool.query(
    'SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100',
    [auth.uid]
  );
  return rows.map(mapTicketRow);
}

/**
 * Creates a real support_tickets row in PostgreSQL and enforces a per-user
 * hourly rate limit backed by Postgres (survives restarts, works multi-instance).
 */
async function createSupportTicket(dbPool, auth, input, hourlyLimit = 10) {
  return withTransaction(dbPool, async (client) => {
    await ensureUserRow(client, auth);
    const recent = await client.query(
      `SELECT COUNT(*)::int AS count FROM support_tickets
       WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [auth.uid]
    );
    if (Number(recent.rows[0].count) >= hourlyLimit) {
      throw new HttpError(
        429,
        'RATE_LIMITED',
        `You have submitted ${hourlyLimit} support requests in the last hour. Please try again later.`
      );
    }

    const { rows } = await client.query(
      `INSERT INTO support_tickets (user_id, category, message)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [auth.uid, input.category, input.message]
    );
    return mapTicketRow(rows[0]);
  });
}

module.exports = {
  getAccount,
  bootstrapAccount,
  updateProfile,
  listUserAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  selectAddress,
  listFavoriteIds,
  addFavorite,
  removeFavorite,
  mergeFavorites,
  listSupportTickets,
  createSupportTicket,
};
