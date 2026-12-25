// Android only: shows a notification when Google hands one over, and opens the journal when it is tapped.
// An iPhone from iOS 18.4 shows them by itself. This file keeps nothing, reads nothing from the journal and never answers for the website.
addEventListener("install", () => skipWaiting());
addEventListener("activate", event => event.waitUntil(clients.claim()));
addEventListener("push", event => {
  let n = {}; try { n = event.data.json().notification || {}; } catch(e) {}
  const who = (String(n.navigate).split("#")[1] || "").split(".")[1], face = /^[a-z]+$/i.test(who || "") ? "faces/" + who + ".png" : "icon-192.png"; // whoever came by, or Jiya herself
  event.waitUntil(registration.showNotification(n.title || "Jiya", {body:n.body || "I'm here when you want to talk.", tag:"jiya", icon:face, badge:"badge-96.png", data:n.navigate}));
});
addEventListener("notificationclick", event => {
  event.notification.close();
  const to = new URL(event.notification.data || "./", registration.scope);
  if(to.origin !== location.origin) return;
  event.waitUntil(clients.matchAll({type:"window", includeUncontrolled:true}).then(open => {
    const here = open.find(c => new URL(c.url).pathname === to.pathname);
    if(!here) return clients.openWindow(to.href);
    if(to.hash) here.postMessage({to:to.hash.slice(1)}); // the open page goes to what it was about
    return here.focus();
  }));
});
