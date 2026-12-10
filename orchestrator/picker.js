/* SPDX-License-Identifier: MIT
 * Based on the visible picker controls in ChatGPT Exporter 3.1.0-DE.
 * Copyright (c) 2022-Present Pionxzh. See docs/orchestrator/picker-provenance.md.
 */
(() => {
  "use strict";

  const pickerSelector = 'button[data-composer-navigation-target="reasoning"][aria-haspopup="menu"], button[data-testid="model-switcher-dropdown-button"][aria-haspopup="menu"]';
  const menuSelector = '[role="menu"], [role="listbox"]';
  const effortOrder = ["none", "medium", "high", "max", "pro", "ultra"];
  const effortAliases = { none: ["instant", "sofort"], medium: ["medium", "mittel"], high: ["high", "hoch"], max: ["extra high", "extra hoch", "sehr hoch", "maximal"], pro: ["pro"], ultra: ["ultra"] };

  const unique = items => items.length === 1 ? items[0] : null;
  const shown = el => Boolean(el?.isConnected && el.getClientRects().length &&
    !el.closest('[hidden], [inert], [aria-hidden="true"], [data-app-shell-active-page="false"]') &&
    (!CSS.supports("selector(:popover-open)") || !el.closest('[popover]:not(:popover-open)')) &&
    getComputedStyle(el).visibility !== "hidden");
  const enabled = el => Boolean(el && !el.matches(':disabled, [disabled], [data-disabled]:not([data-disabled="false"])') &&
    !el.closest('[inert], [aria-disabled="true"], [data-locked="true"], :is(button, [role="button"], [role="menuitemradio"], [role="option"], [role="slider"])[data-disabled]:not([data-disabled="false"])'));
  const visible = (el, selector) => [...el.querySelectorAll(selector)].filter(shown);
  const effortId = effort => effort === "extra-high" ? "max" : effort;
  const labels = el => [el.getAttribute("aria-label"), el.textContent].filter(Boolean).map(value => value.normalize("NFKC").replace(/\s+/g, " ").trim());

  function scope(conversationUrl) {
    if (location.href !== conversationUrl) return null;
    const active = [...document.querySelectorAll('[data-app-shell-active-page="true"]')];
    const page = unique(active.length ? active.filter(shown) : visible(document, "main"));
    const form = page && unique(visible(page, 'form[data-chatgpt-composer], form:has(#prompt-textarea), form:has(.ProseMirror[contenteditable="true"][aria-label*="ChatGPT" i])'));
    const field = form && unique(visible(form, '#prompt-textarea, .ProseMirror[contenteditable="true"][aria-label*="ChatGPT" i]'));
    return form && field ? { page, form, field, visit: page.getAttribute("data-rail-home-visit"),
      fresh: !/\/c\//.test(conversationUrl) && !visible(page, '[data-message-author-role="user"], [data-conversation-role="user"]').length } : null;
  }

  function picker(target) {
    return target && unique(visible(target.form, pickerSelector));
  }

  function ownedMenu(trigger) {
    if (!trigger || trigger.getAttribute("aria-expanded") === "false") return null;
    const direct = document.getElementById(trigger.getAttribute("aria-controls"));
    if (direct?.matches(menuSelector) && shown(direct) && direct.getAttribute("data-state") !== "closed") return direct;
    return unique(visible(document, menuSelector).filter(el => trigger.id &&
      (el.getAttribute("aria-labelledby") || "").split(/\s+/).includes(trigger.id) && el.getAttribute("data-state") !== "closed"));
  }

  // Native temporary/personalization controls adapted from the supplied Exporter's Chat defaults block.
  const temporaryId = '[data-testid="temporary-chat-button"], [data-testid="temporary-chat-toggle"], [data-testid="temporary-chat-toggle-button"], [data-testid="temporary-chat-switch"]';
  const temporaryOn = /^(temporärer chat|temporary(?: chat)?|turn on temporary chat|enable temporary chat|start temporary chat|temporären chat aktivieren|temporären chat starten)$/i;
  const temporaryOff = /^(temporären chat deaktivieren|temporären chat beenden|temporären chat verlassen|turn off temporary chat|disable temporary chat|exit temporary chat|leave temporary chat)$/i;
  function headerControls(target) {
    return target ? visible(document, 'button, [role="button"], [role="switch"], [aria-haspopup="menu"], [aria-haspopup="listbox"]').filter(el => {
      if (el.closest('nav, [role="navigation"], form, dialog, [role="dialog"], [role="menu"], [role="listbox"]')) return false;
      const owner = el.closest('[data-app-shell-active-page]');
      return owner ? owner === target.page : target.page.contains(el) || !el.closest("main");
    }) : [];
  }
  function temporary(target) {
    const candidates = headerControls(target).filter(el => el.matches(temporaryId) || labels(el).some(label => temporaryOn.test(label) || temporaryOff.test(label)));
    const el = unique(candidates);
    if (!el) return { on: null, ambiguous: candidates.length > 1 };
    const pressed = el.getAttribute("aria-pressed") ?? el.getAttribute("aria-checked");
    const data = el.getAttribute("data-state");
    const states = [pressed === "true" ? true : pressed === "false" ? false : null,
      /^(checked|on)$/.test(data) ? true : /^(unchecked|off)$/.test(data) ? false : null,
      labels(el).some(label => temporaryOff.test(label)) ? true : labels(el).some(label => temporaryOn.test(label) && !/^(temporärer chat|temporary(?: chat)?)$/i.test(label)) ? false : null];
    const icons = [...el.querySelectorAll("svg use")].map(use => (use.getAttribute("href") || use.getAttribute("xlink:href") || "").split("#").pop());
    if (icons.some(id => /^codex-icon-incognito-fill-/.test(id))) states.push(true);
    if (icons.some(id => /^codex-icon-incognito-(?!fill-)/.test(id))) states.push(false);
    const known = [...new Set(states.filter(value => value != null))];
    return { el, on: pressed === "mixed" || known.length !== 1 ? null : known[0], ambiguous: known.length > 1 || pressed === "mixed" };
  }
  function personalMode(el) {
    const values = labels(el).map(label => /^(nicht personalisiert|unpersonalisiert|ohne personalisierung|unpersonalized|unpersonalised|without personalization)$/i.test(label) ? "UNPERSONALIZED" :
      /^(personalisiert|mit personalisierung|personalized|personalised|with personalization)$/i.test(label) ? "PERSONALIZED" : null).filter(Boolean);
    return unique([...new Set(values)]);
  }
  function personalControl(target) {
    return unique(headerControls(target).filter(el => /^(menu|listbox)$/.test(el.getAttribute("aria-haspopup")) &&
      (personalMode(el) || labels(el).some(label => /^(personalisierung|personalization|personalisation)$/i.test(label)))));
  }
  function nativeState(target) {
    const temp = temporary(target);
    const banner = target && visible(target.page, 'h1, [role="heading"]').some(el => labels(el).some(label => /^(temporärer chat|temporary chat)$/i.test(label)));
    const chatType = temp.ambiguous || temp.on === false && banner ? undefined : temp.on === true || !temp.el && banner ? "TEMPORARY" : temp.on === false ? "REGULAR" : undefined;
    let personalization;
    if (chatType === "TEMPORARY") {
      const trigger = personalControl(target), menu = ownedMenu(trigger);
      const checked = menu ? visible(menu, '[role="menuitemradio"], [role="option"]').filter(row =>
        row.getAttribute("aria-checked") === "true" || row.getAttribute("aria-selected") === "true" || row.getAttribute("data-state") === "checked") : [];
      const states = [trigger && personalMode(trigger), ...checked.map(personalMode)].filter(Boolean);
      if (target) for (const paragraph of visible(target.page, "p")) {
        if (target.form.contains(paragraph)) continue;
        if (labels(paragraph).some(label => /^(This chat (?:will )?ignore(?:s)? memory, plugins, and custom instructions|Dieser Chat (?:ignoriert Erinnerungen|(?:berücksichtigt|verwendet|nutzt) keine Erinnerungen), Plugins und benutzerdefinierte)/i.test(label))) states.push("UNPERSONALIZED");
        if (labels(paragraph).some(label => /^(This chat can reference memory, plugins, and custom instructions|Dieser Chat kann Erinnerungen, Plugins und benutzerdefinierte)/i.test(label))) states.push("PERSONALIZED");
      }
      personalization = checked.length > 1 ? undefined : unique([...new Set(states)]);
    }
    return { ...(chatType && { chatType }), ...(personalization && { temporaryPersonalization: personalization }), ...(target?.visit && { visitId: target.visit }) };
  }

  function read({ conversationUrl }) {
    const target = scope(conversationUrl);
    if (target && visible(target.form, '[data-testid="stop-button"]').length) return { status: "BUSY" };
    const trigger = picker(target);
    const model = trigger?.getAttribute("data-selected-model");
    const effort = effortId(trigger?.getAttribute("data-selected-reasoning-effort"));
    return model && effort ? { status: "READY", model, effort, ...nativeState(target) } : { status: "UI_CHANGED" };
  }

  function key(el, name) {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true }));
  }

  async function waitFor(readValue, check, duration = 650) {
    const end = Date.now() + duration;
    do {
      await check();
      const value = await readValue();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 45));
    } while (Date.now() < end);
    return null;
  }

  async function configure({ conversationUrl, model, effort, chatType, temporaryPersonalization, allowNew = false, beforeModeChange, guard = () => true }) {
    const target = scope(conversationUrl);
    if (!target) throw new Error("UI_CHANGED");
    const focus = document.activeElement;
    const opened = new Map();
    const checkedEffort = effortId(effort);

    async function check() {
      if (!await guard()) throw new Error("CHECK_REQUIRED");
      return checkNative();
    }
    function checkNative() {
      const current = scope(conversationUrl);
      if (!current || current.page !== target.page || current.form !== target.form || current.field !== target.field || current.visit !== target.visit) {
        throw new Error("UI_CHANGED");
      }
      if (target.field.value ?? target.field.textContent) throw new Error("USER_DRAFT");
      if (visible(document, 'dialog[open], [role="dialog"]').some(el => el.getAttribute("data-state") !== "closed")) throw new Error("BUSY");
      const observed = read({ conversationUrl });
      if (observed.status !== "READY") throw new Error(observed.status);
      return observed;
    }

    async function menu() {
      await check();
      checkNative();
      const trigger = picker(target);
      const existing = ownedMenu(trigger);
      if (existing && opened.has(existing)) return existing;
      if (!enabled(trigger) || visible(document, `${menuSelector}, dialog[open], [role="dialog"]`).some(el => el.getAttribute("data-state") !== "closed")) {
        throw new Error("BUSY");
      }
      if (trigger.id.startsWith("radix-")) {
        trigger.dispatchEvent(new PointerEvent("pointerdown", { button: 0, buttons: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true }));
      } else {
        trigger.click();
      }
      const found = await waitFor(() => ownedMenu(trigger), check);
      if (!found) throw new Error("UI_CHANGED");
      opened.set(found, trigger);
      return found;
    }

    function rows(container) {
      return visible(container, '[role="menuitemradio"], [role="option"]').filter(row => row.closest(menuSelector) === container);
    }

    async function selectModel() {
      let container = await menu();
      const modelId = row => row.getAttribute("data-model-id") || row.getAttribute("data-model-value") || row.getAttribute("data-model");
      let options = rows(container).filter(modelId);
      const expand = unique(visible(container, '[data-model-picker-view-toggle="true"]'));
      if (!options.some(row => modelId(row) === model) && expand && enabled(expand)) {
        await check();
        checkNative();
        if (!shown(expand) || !enabled(expand) || ownedMenu(picker(target)) !== container) throw new Error("UI_CHANGED");
        expand.click();
        await waitFor(() => {
          const expanded = ownedMenu(picker(target));
          return expanded && rows(expanded).some(row => modelId(row) === model);
        }, check);
        const trigger = picker(target);
        const expanded = ownedMenu(trigger);
        if (expanded) opened.set(expanded, trigger);
        container = await menu();
        options = rows(container).filter(modelId);
      }
      if (!options.length) throw new Error("UI_CHANGED");
      const matches = options.filter(row => modelId(row) === model);
      if (matches.length > 1) throw new Error("UI_CHANGED");
      const desired = matches[0];
      if (!desired || !enabled(desired)) throw new Error("PREFERRED_UNAVAILABLE");
      await check();
      checkNative();
      if (!shown(desired) || !enabled(desired) || ownedMenu(picker(target)) !== container) throw new Error("UI_CHANGED");
      desired.click();
      if (!await waitFor(() => read({ conversationUrl }).model === model, check)) throw new Error("MODEL_MISMATCH");
    }

    async function selectEffort() {
      let container = await menu();
      const rowEffort = row => effortId(row.getAttribute("data-thinking-tier") || row.getAttribute("data-reasoning-effort")) ||
        Object.keys(effortAliases).find(value => labels(row).some(label => effortAliases[value].includes(label.toLowerCase())));
      const options = rows(container).filter(row => !row.hasAttribute("data-model-selected") && rowEffort(row));
      const matching = options.filter(row => rowEffort(row) === checkedEffort);
      if (matching.length > 1) throw new Error("UI_CHANGED");
      const [direct] = matching;
      if (direct) {
        if (!enabled(direct)) throw new Error("PREFERRED_UNAVAILABLE");
        await check();
        checkNative();
        if (!shown(direct) || !enabled(direct) || ownedMenu(picker(target)) !== container) throw new Error("UI_CHANGED");
        direct.click();
        if (await waitFor(() => read({ conversationUrl }).effort === checkedEffort, check)) return;
      }

      const attempted = new Set();
      while (attempted.size < effortOrder.length) {
        const current = (await check()).effort;
        if (current === checkedEffort) return;
        if (attempted.has(current)) break;
        attempted.add(current);
        container = await menu();
        const track = unique(visible(container, '[data-model-picker-power-slider], [data-model-reasoning-effort-slider]'));
        if (!track) throw new Error(options.length ? "PREFERRED_UNAVAILABLE" : "UI_CHANGED");
        const slider = track.matches('[role="slider"]') ? track : unique(visible(track, '[role="slider"]'));
        const raw = ["aria-valuemin", "aria-valuemax", "aria-valuenow"].map(attr => slider?.getAttribute(attr));
        if (raw.some(value => typeof value !== "string" || !/^\d+$/.test(value))) throw new Error("UI_CHANGED");
        const [min, max, now] = raw.map(Number);
        const index = effortOrder.indexOf(current);
        const desired = effortOrder.indexOf(checkedEffort);
        if (index < 0 || desired < 0 || max - min > 5 || now < min || now > max) throw new Error("UI_CHANGED");
        const next = now + (desired > index ? 1 : -1);
        const ticks = [...track.querySelectorAll("[data-selected]")];
        if (next < min || next > max || ticks.length === max - min + 1 && !enabled(ticks[next - min])) {
          throw new Error("PREFERRED_UNAVAILABLE");
        }
        const keyTarget = track.closest('[data-reasoning-slider="true"]') || track.querySelector('[data-orientation="horizontal"][aria-disabled="false"]') || slider;
        if (!enabled(keyTarget)) throw new Error("PREFERRED_UNAVAILABLE");
        await check();
        checkNative();
        if (!shown(keyTarget) || !enabled(keyTarget) || ownedMenu(picker(target)) !== container) throw new Error("UI_CHANGED");
        key(keyTarget, desired > index ? "ArrowRight" : "ArrowLeft");
        if (!await waitFor(() => read({ conversationUrl }).effort !== current, check)) break;
      }
      throw new Error("EFFORT_MISMATCH");
    }

    try {
      let native = await check();
      if (chatType && native.chatType !== chatType) {
        if (!allowNew || !target.fresh) throw new Error("CHAT_TYPE_MISMATCH");
        const temp = temporary(target);
        if (!native.chatType || !temp.el || temp.on == null || !enabled(temp.el)) throw new Error("CHAT_TYPE_UNAVAILABLE");
        if (beforeModeChange) await beforeModeChange();
        await check();
        native = checkNative();
        if (!native.chatType) throw new Error("CHAT_TYPE_UNAVAILABLE");
        if (native.chatType !== chatType) {
          const current = temporary(target);
          if (current.on == null) throw new Error("CHAT_TYPE_UNAVAILABLE");
          if (!shown(temp.el) || !enabled(temp.el) || current.el !== temp.el || current.on !== temp.on || visible(document, menuSelector).length) throw new Error("UI_CHANGED");
          temp.el.click();
          return { status: "TRANSITION" };
        }
      }
      if (temporaryPersonalization && native.temporaryPersonalization !== temporaryPersonalization) {
        if (native.chatType !== "TEMPORARY" || !allowNew || !target.fresh) throw new Error("PERSONALIZATION_UNAVAILABLE");
        const trigger = personalControl(target);
        if (!trigger || !enabled(trigger)) throw new Error("PERSONALIZATION_UNAVAILABLE");
        await check();
        checkNative();
        if (personalControl(target) !== trigger || !shown(trigger) || !enabled(trigger) || visible(document, menuSelector).length) throw new Error("BUSY");
        if (trigger.id.startsWith("radix-")) trigger.dispatchEvent(new PointerEvent("pointerdown", { button: 0, buttons: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true }));
        else trigger.click();
        const container = await waitFor(() => ownedMenu(trigger), check);
        if (!container) throw new Error("PERSONALIZATION_UNAVAILABLE");
        opened.set(container, trigger);
        const desired = unique(rows(container).filter(row => personalMode(row) === temporaryPersonalization));
        if (!desired || !enabled(desired)) throw new Error("PERSONALIZATION_UNAVAILABLE");
        await check();
        checkNative();
        if (ownedMenu(trigger) !== container || !shown(desired) || !enabled(desired)) throw new Error("UI_CHANGED");
        desired.click();
        if (!await waitFor(() => read({ conversationUrl }).temporaryPersonalization === temporaryPersonalization, check)) throw new Error("PERSONALIZATION_MISMATCH");
      }
      if (model && (await check()).model !== model) await selectModel();
      if (checkedEffort && (await check()).effort !== checkedEffort) await selectEffort();
    } finally {
      const mayClean = async () => { try { await check(); return true; } catch { return false; } };
      const stillNative = () => { try { checkNative(); return true; } catch { return false; } };
      for (const [container, trigger] of opened) {
        if (await mayClean() && stillNative() && ownedMenu(trigger) === container) {
          key(container.contains(document.activeElement) ? document.activeElement : container, "Escape");
        }
      }
      if (await mayClean() && stillNative() && focus?.isConnected && target.form.contains(focus)) focus.focus({ preventScroll: true });
    }
    const verified = await check();
    if (model && verified.model !== model) throw new Error("MODEL_MISMATCH");
    if (checkedEffort && verified.effort !== checkedEffort) throw new Error("EFFORT_MISMATCH");
    if (chatType && verified.chatType !== chatType) throw new Error("CHAT_TYPE_MISMATCH");
    if (temporaryPersonalization && verified.temporaryPersonalization !== temporaryPersonalization) throw new Error("PERSONALIZATION_MISMATCH");
    return verified;
  }

  globalThis.YOLOOrchestratorPicker = Object.freeze({ read, configure });
})();
