/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Regression test for gh-8752: zen.glance.enabled is the master switch for
// Glance. With it false, no zen.glance.* sub-pref may open a glance, even
// when the sub-prefs still request Glance behaviour.

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["zen.glance.enabled", false],
      ["zen.glance.enable-contextmenu-search", true],
      ["zen.glance.open-essential-external-links", true],
      ["zen.glance.activation-modifiers", "shift"],
    ],
  });
  registerCleanupFunction(async () => {
    await SpecialPowers.popPrefEnv();
  });
});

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
