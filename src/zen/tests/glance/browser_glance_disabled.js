/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Regression test for gh-8752: zen.glance.enabled is the master switch for
// Glance. With it false, no zen.glance.* sub-pref may open a glance, even
// when the sub-prefs still request Glance behaviour. Covers the manager
// chokepoints plus the bookmark, content-click and context-menu paths,
// which must leave the original click/navigation untouched while disabled.

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["zen.glance.enabled", false],
      ["zen.glance.enable-contextmenu-search", true],
      ["zen.glance.open-essential-external-links", true],
      ["zen.glance.activation-modifiers", "shift"],
      // Isolate the Glance link action from the split / little-window ones.
      ["zen.splitView.link-activation-method", "none"],
      ["zen.little-window.link-activation-method", "none"],
    ],
  });
  registerCleanupFunction(async () => {
    await SpecialPowers.popPrefEnv();
  });
});

const GLANCE_MENU_ITEM = "context-zenOpenLinkInGlance";
// Minimal page with one link, served as a data: URL (as in the
// scroll-to-text-fragment context-menu test).
const LINK_PAGE_URL =
  "data:text/html;base64," +
  btoa(
    'data:text/html,<a id="theLink" href="https://example.com/">Open link</a>'
  );

async function glanceMenuItemHidden(browser) {
  const menu = document.getElementById("contentAreaContextMenu");
  const shown = BrowserTestUtils.waitForEvent(menu, "popupshown");
  await BrowserTestUtils.synthesizeMouseAtCenter(
    "#theLink",
    { type: "contextmenu", button: 2 },
    browser
  );
  await shown;
  const hiddenPopup = BrowserTestUtils.waitForEvent(menu, "popuphidden");
  const hidden = menu.ownerDocument.getElementById(GLANCE_MENU_ITEM).hidden;
  menu.hidePopup();
  await hiddenPopup;
  return hidden;
}

async function dispatchShiftClickOnExampleLink(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const link = content.document.querySelector(
      'a[href="https://www.iana.org/domains/example"]'
    );
    if (!link) {
      return { found: false, defaultPrevented: null };
    }
    let defaultPrevented = null;
    link.addEventListener("click", event => {
      defaultPrevented = event.defaultPrevented;
    });
    const view = link.ownerDocument.defaultView;
    link.dispatchEvent(
      new view.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        shiftKey: true,
        button: 0,
      })
    );
    return { found: true, defaultPrevented };
  });
}

add_task(async function test_Glance_Disabled_Master_Pref() {
  ok(
    !gZenGlanceManager.isEnabled(),
    "Glance should report itself disabled while zen.glance.enabled is false"
  );

  const glanceTab = await gZenGlanceManager.openGlance({
    url: "https://example.com",
    clientX: 0,
    clientY: 0,
    width: 0,
    height: 0,
    triggeringPrincipal:
      Services.scriptSecurityManager.getSystemPrincipal(),
  });
  is(
    glanceTab,
    null,
    "openGlance must not open a glance while zen.glance.enabled is false"
  );
  ok(
    !gBrowser.selectedTab.hasAttribute("zen-glance-tab"),
    "The selected tab must not become a glance tab"
  );

  const detached = await gZenGlanceManager.openDetachedGlance({
    url: "https://example.com",
    clientX: 0,
    clientY: 0,
    triggeringPrincipal:
      Services.scriptSecurityManager.getSystemPrincipal(),
  });
  is(
    detached,
    null,
    "openDetachedGlance must not open a glance while zen.glance.enabled is false"
  );
});

add_task(async function test_Glance_Disabled_Bookmark_Not_Claimed() {
  let defaultPrevented = false;
  let stopped = false;
  gZenGlanceManager.openGlanceForBookmark({
    shiftKey: true,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    target: gBrowser.selectedTab,
    preventDefault() {
      defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
  });
  ok(
    !defaultPrevented,
    "Bookmark click must not be prevented while Glance is disabled"
  );
  ok(
    !stopped,
    "Bookmark click must not be stopped while Glance is disabled"
  );
});

add_task(async function test_Glance_Disabled_ContextMenuItem_Hidden() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: LINK_PAGE_URL },
    async browser => {
      ok(
        await glanceMenuItemHidden(browser),
        "Open link in Glance must be hidden while zen.glance.enabled is false"
      );
    }
  );
});

add_task(async function test_Glance_Enabled_ContextMenuItem_Visible() {
  await SpecialPowers.pushPrefEnv({
    set: [["zen.glance.enabled", true]],
  });
  try {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: LINK_PAGE_URL },
      async browser => {
        ok(
          !(await glanceMenuItemHidden(browser)),
          "Open link in Glance must be visible while zen.glance.enabled is true"
        );
      }
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_Glance_Disabled_ShiftClick_Does_Not_Claim_Link() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: "https://example.com/" },
    async browser => {
      await BrowserTestUtils.browserLoaded(browser, false);
      const result = await dispatchShiftClickOnExampleLink(browser);
      ok(result.found, "example.com should contain its outbound link");
      is(
        result.defaultPrevented,
        false,
        "Shift+click must reach the link unclaimed while Glance is disabled"
      );
      ok(
        ![...gBrowser.tabs].some(tab => tab.hasAttribute("zen-glance-tab")),
        "No glance tab should open while Glance is disabled"
      );
    }
  );
});

add_task(async function test_Glance_Enabled_ShiftClick_Opens_Glance() {
  await SpecialPowers.pushPrefEnv({
    set: [["zen.glance.enabled", true]],
  });
  try {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: "https://example.com/" },
      async browser => {
        await BrowserTestUtils.browserLoaded(browser, false);
        const result = await dispatchShiftClickOnExampleLink(browser);
        ok(result.found, "example.com should contain its outbound link");
        is(
          result.defaultPrevented,
          null,
          "Shift+click must be claimed by Glance while it is enabled"
        );
        await TestUtils.waitForCondition(
          () =>
            [...gBrowser.tabs].some(tab =>
              tab.hasAttribute("zen-glance-tab")
            ),
          "Shift+click should open a glance while zen.glance.enabled is true"
        );
        const glanceTab = [...gBrowser.tabs].find(tab =>
          tab.hasAttribute("zen-glance-tab")
        );
        BrowserTestUtils.removeTab(glanceTab);
      }
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});
