"use client";

export default function LogoutButton({ className }) {
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await fetch("/api/logout", { method: "POST" });
        window.location.href = "/login";
      }}
    >
      Log out
    </button>
  );
}
