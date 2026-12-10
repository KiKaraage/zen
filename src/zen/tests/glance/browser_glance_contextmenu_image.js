/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const IMAGE_URL = "https://example.com/image.png";
const LINK_URL = "https://example.com/linked-page";
const CONTEXTMENU_PREF = "zen.glance.enable-contextmenu-search";
const GLANCE_ITEM = "context-zenOpenImageInGlance";
const STOCK_ITEM = "context-viewimage";

const PAGE_HTML =
  "<img id='theImg' src='" +
  IMAGE_URL +
  "' style='width:50px;height:50px'>" +
  "<a id='theLink' href='" +
  LINK_URL +
  "'><img id='linkedImg' src='" +
  IMAGE_URL +
  "' style='width:50px;height:50px'></a>" +
  "<div id='bgImg' style='width:50px;height:50px;" +
  "background-image:url(" +
  IMAGE_URL +
  ")'></div>" +
  "<canvas id='theCanvas' width='50' height='50'></canvas>";
const PAGE_URL =
  "data:text/html;base64," +
  btoa("<html><body>" + PAGE_HTML + "</body></html>");

async function withContextMenuPref(value, callback) {
  await SpecialPowers.pushPrefEnv({
    set: [[CONTEXTMENU_PREF, value]],
  });
  try {
    await callback();
  } finally {
    await SpecialPowers.popPrefEnv();
  }
}

async function openContextMenu(browser, selector) {
  const menu = document.getElementById("contentAreaContextMenu");
  const shown = BrowserTestUtils.waitForEvent(menu, "popupshown");
  await BrowserTestUtils.synthesizeMouseAtCenter(
    selector,
    { type: "contextmenu", button: 2 },
    browser
  );
  await shown;
  return menu;
}

async function activateMenuItem(menu, itemId) {
  const item = menu.ownerDocument.getElementById(itemId);
  ok(item, itemId + " exists in the context menu");
  ok(!item.hidden, itemId + " is visible");
  const popupHidden = BrowserTestUtils.waitForEvent(menu, "popuphidden");
  menu.activateItem(item);
  await popupHidden;
  return item;
}

function assertMenuItems(menu, glanceVisible) {
  const glanceItem = menu.ownerDocument.getElementById(GLANCE_ITEM);
  const stockItem = menu.ownerDocument.getElementById(STOCK_ITEM);
  ok(glanceItem, GLANCE_ITEM + " exists in the context menu");
  ok(stockItem, STOCK_ITEM + " exists in the context menu");
  is(
    !glanceItem.hidden,
    glanceVisible,
    glanceVisible
      ? "Glance image item replaces the stock item"
      : "Glance image item is hidden"
  );
  is(
    !stockItem.hidden,
    !glanceVisible,
    glanceVisible
      ? "Stock image item is hidden while Glance replaces it"
      : "Stock image item is visible while Glance is off"
  );
}

async function closeGlance() {
  await window.gZenGlanceManager.closeGlance({ onTabClose: true });
}

add_task(async function test_image_glance_replaces_stock_when_pref_on() {
  await withContextMenuPref(true, async () => {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: PAGE_URL },
      async browser => {
        const menu = await openContextMenu(browser, "#theImg");
        await assertMenuItems(menu, true);

        const opened = BrowserTestUtils.waitForNewTab(gBrowser, IMAGE_URL);
        await activateMenuItem(menu, GLANCE_ITEM);
        const tab = await opened;
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false);
        ok(
          tab.hasAttribute("zen-glance-tab"),
          "Opening an image opens a glance tab"
        );
        is(
          tab.linkedBrowser.currentURI.spec,
          IMAGE_URL,
          "Glance tab loaded the image URL"
        );
        await closeGlance();
      }
    );
  });
});

add_task(async function test_image_stock_when_pref_off() {
  await withContextMenuPref(false, async () => {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: PAGE_URL },
      async browser => {
        const menu = await openContextMenu(browser, "#theImg");
        await assertMenuItems(menu, false);

        const opened = BrowserTestUtils.waitForNewTab(gBrowser, IMAGE_URL);
        await activateMenuItem(menu, STOCK_ITEM);
        const tab = await opened;
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false);
        ok(
          !tab.hasAttribute("zen-glance-tab"),
          "Stock item opens a plain tab when the pref is off"
        );
        is(
          tab.linkedBrowser.currentURI.spec,
          IMAGE_URL,
          "Plain tab loaded the image URL"
        );
        BrowserTestUtils.removeTab(tab);
      }
    );
  });
});

add_task(async function test_linked_image_opens_image_not_link() {
  await withContextMenuPref(true, async () => {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: PAGE_URL },
      async browser => {
        const menu = await openContextMenu(browser, "#linkedImg");
        const opened = BrowserTestUtils.waitForNewTab(gBrowser, IMAGE_URL);
        await activateMenuItem(menu, GLANCE_ITEM);
        const tab = await opened;
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false);
        ok(tab.hasAttribute("zen-glance-tab"), "Linked image opens glance");
        is(
          tab.linkedBrowser.currentURI.spec,
          IMAGE_URL,
          "Glance loaded the image URL, not the link URL"
        );
        await closeGlance();
      }
    );
  });
});

add_task(async function test_background_image_glance() {
  await withContextMenuPref(true, async () => {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: PAGE_URL },
      async browser => {
        const menu = await openContextMenu(browser, "#bgImg");
        const opened = BrowserTestUtils.waitForNewTab(gBrowser, IMAGE_URL);
        await activateMenuItem(menu, GLANCE_ITEM);
        const tab = await opened;
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false);
        ok(tab.hasAttribute("zen-glance-tab"), "Background image opens glance");
        is(
          tab.linkedBrowser.currentURI.spec,
          IMAGE_URL,
          "Glance loaded the background image URL"
        );
        await closeGlance();
      }
    );
  });
});

add_task(async function test_canvas_glance() {
  await withContextMenuPref(true, async () => {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: PAGE_URL },
      async browser => {
        const menu = await openContextMenu(browser, "#theCanvas");
        const opened = BrowserTestUtils.waitForNewTab(gBrowser, url =>
          url.startsWith("blob:")
        );
        await activateMenuItem(menu, GLANCE_ITEM);
        const tab = await opened;
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false);
        ok(tab.hasAttribute("zen-glance-tab"), "Canvas opens glance");
        ok(
          tab.linkedBrowser.currentURI.spec.startsWith("blob:"),
          "Glance loaded the canvas blob URL"
        );
        await closeGlance();
      }
    );
  });
});
