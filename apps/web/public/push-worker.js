self.addEventListener("push", (event) => {
  const title = new URL(self.location.href).searchParams.get("title");
  event.waitUntil(self.registration.showNotification(title || "bod", { tag: "bod-inbox" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/app/notifications"));
});
