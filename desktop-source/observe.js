// Browser events only wake the worker. Identity and consent checks stay in Node.
export async function observe(tab, wake) {
  if (tab.__scoutObserved) return;
  const binding = "scoutInboxChanged";
  await tab.exposeBinding(binding, ({ frame }) => {
    if (
      frame === tab.mainFrame() &&
      new URL(frame.url()).origin === "https://web.whatsapp.com"
    )
      wake();
  });
  function install() {
    if (
      window.top !== window ||
      location.origin !== "https://web.whatsapp.com" ||
      window.__scoutWatching
    )
      return;
    window.__scoutWatching = true;
    let timer;
    new MutationObserver((events) => {
      if (
        timer ||
        !events.some(
          (e) =>
            e.target.parentElement?.closest(
              '#main,#pane-side,[data-testid="chat-list"]',
            ) ||
            e.target.matches?.('#main,#pane-side,[data-testid="chat-list"]'),
        )
      )
        return;
      timer = setTimeout(() => {
        timer = null;
        window.scoutInboxChanged().catch(() => {});
      }, 220);
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label", "data-id"],
    });
  }
  await tab.addInitScript(install);
  await tab.evaluate(install);
  tab.__scoutObserved = true;
}
