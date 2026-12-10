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

function glanceTabs() {
  return [...gBrowser.tabs].filter(tab =>
    tab.hasAttribute("zen-glance-tab")
  );
}

// Create our own link on the test-server blank page instead of relying on
// live example.com markup (pattern from browser_nested_hrefless_links.js).
// The click listener records whether the event was already claimed
// (defaultPrevented) by the time it reached the link; "unset" means the
// listener never ran, i.e. a capture-phase handler claimed the click.
async function createGlanceLink(browser) {
  await SpecialPowers.spawn(browser, [], () => {
    const link = content.document.createElement("a");
    link.id = "glanceLink";
    link.href = "https://example.com/target";
    link.textContent = "target";
    link.dataset.clickDefaultPrevented = "unset";
    link.addEventListener("click", event => {
      link.dataset.clickDefaultPrevented = String(event.defaultPrevented);
    });
    content.document.body.appendChild(link);
  });
}

async function glanceLinkClickDefaultPrevented(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    return (
      content.document.getElementById("glanceLink")?.dataset
        .clickDefaultPrevented ?? "missing"
    );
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
    "https://example.com/blank_404",
    async function (browser) {
      await createGlanceLink(browser);
      const glanceTabsBefore = glanceTabs();
      // An unclaimed Shift+click reaches the default action: a new window.
      const openedWindow = BrowserTestUtils.waitForNewWindow();
      await BrowserTestUtils.synthesizeMouseAtCenter(
        "#glanceLink",
        { shiftKey: true },
        browser
      );
      is(
        await glanceLinkClickDefaultPrevented(browser),
        "false",
        "Shift+click must reach the link unclaimed while Glance is disabled"
      );
      const popup = await openedWindow;
      await popup.gZenStartup.promiseInitialized;
      await BrowserTestUtils.closeWindow(popup);
      is(
        glanceTabs().length,
        glanceTabsBefore.length,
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
      "https://example.com/blank_404",
      async function (browser) {
        await createGlanceLink(browser);
        const glanceTabsBefore = new Set(glanceTabs());
        await BrowserTestUtils.synthesizeMouseAtCenter(
          "#glanceLink",
          { shiftKey: true },
          browser
        );
        is(
          await glanceLinkClickDefaultPrevented(browser),
          "unset",
          "Shift+click must be claimed by Glance while it is enabled"
        );
        await TestUtils.waitForCondition(
          () => glanceTabs().some(tab => !glanceTabsBefore.has(tab)),
          "Shift+click should open a glance while zen.glance.enabled is true"
        );
        const glanceTab = glanceTabs().find(
          tab => !glanceTabsBefore.has(tab)
        );
        BrowserTestUtils.removeTab(glanceTab);
      }
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});
