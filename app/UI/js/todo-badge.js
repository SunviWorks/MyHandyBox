// MyHandyBox
// Developed by Aseem Sharma
//
// The number of due to-dos on the icon of the INSTALLED app (the browser's Badging API). An ordinary tab, or a browser without
// the API, does nothing; the tab title and the menu show the count either way (todo-everywhere.js).
// The browser and the system decide how it looks. Part of "app badge": see design-decisions.md for how to take it out.

function showAppBadge(count) {
  const asked = count ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.();
  asked?.catch(() => {});      // silent-ok: the badge is an extra; a browser may refuse it
}
