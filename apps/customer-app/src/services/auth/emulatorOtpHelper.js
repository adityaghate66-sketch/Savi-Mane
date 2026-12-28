import { authConfig } from '../../config/authConfig';
import { findLatestVerificationCode } from '../../utils/authHelpers';

/**
 * Queries the official Firebase Auth Emulator REST API for the real OTP code
 * that Firebase just generated for `e164Phone`.
 *
 * - Only available when authConfig.mode === 'emulator'. Never used or enabled in
 *   live production mode, where codes arrive by SMS on the real phone only.
 * - Does NOT bypass verification: the code returned here is still verified by
 *   Firebase's own `confirmationResult.confirm(code)` on the server side.
 */
export async function fetchEmulatorCodeForPhone(e164Phone) {
  if (authConfig.mode !== 'emulator' || !authConfig.emulatorUrl) {
    const err = new Error('Emulator code lookup is only available in emulator mode.');
    err.code = 'auth/emulator-only-feature';
    throw err;
  }

  const url = `${authConfig.emulatorUrl}/emulator/v1/projects/${encodeURIComponent(
    authConfig.projectId
  )}/verificationCodes`;

  const response = await fetch(url);
  if (!response.ok) {
    const err = new Error(
      `Could not reach Firebase Auth Emulator at ${authConfig.emulatorUrl} (HTTP ${response.status}). Run "npm run firebase:emulator" in a terminal first.`
    );
    err.code = 'auth/network-request-failed';
    throw err;
  }

  const data = await response.json();
  return findLatestVerificationCode(data, e164Phone);
}
