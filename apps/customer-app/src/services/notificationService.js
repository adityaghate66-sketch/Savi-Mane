const { apiFetch } = require('./apiClient');

async function listNotifications() {
  const data = await apiFetch('/notifications');
  return data.notifications || [];
}

async function markNotificationRead(notificationId) {
  return apiFetch(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
  });
}

module.exports = {
  listNotifications,
  markNotificationRead,
};
