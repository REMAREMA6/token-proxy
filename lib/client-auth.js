// Client-side helper: when the API says the session is gone, clear it and go to login.
export function logoutNow() {
  window.location.assign("/api/logout?next=/login");
}
