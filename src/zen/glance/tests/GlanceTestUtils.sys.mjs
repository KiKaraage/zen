/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export function openGlanceOnTab(window, callback, close = true) {
  return window.gZenGlanceManager
    .openGlance({
      url: "https://example.com",
      clientX: 0,
      clientY: 0,
      width: 0,
      height: 0,
      triggeringPrincipal:
        Services.scriptSecurityManager.getSystemPrincipal(),
    })
    .then(async glanceTab => {
      if (!glanceTab) {
        // e.g. zen.glance.enabled is false: fail loudly instead of calling
        // back with null, whose attribute checks would only throw.
        throw new Error(
          "openGlanceOnTab: Glance did not open; is zen.glance.enabled false?"
        );
      }
      await callback(glanceTab);
      if (close) {
        await window.gZenGlanceManager.closeGlance({
          onTabClose: true,
        });
      }
    });
}
