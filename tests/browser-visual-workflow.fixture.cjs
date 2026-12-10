// Evaluate on an isolated Chromium extension page using synthetic chat bindings.
(async () => {
  const checks = [];
  const id = `graph-${Date.now()}`;
  const run = (type, fields = {}) => YOLOOrchestratorStore.run({ type: `pipeline/${type}`, pipelineId: id, confirmed: true, ...fields });
  const view = () => run("view");
  const button = (text, area = document) => [...area.querySelectorAll("button")].find(node => node.textContent.trim() === text);
  const query = selector => document.querySelector(selector);
  const node = step => query(`.react-flow__node[data-id="${step}"]`);
  const edge = (kind, from, to) => [...document.querySelectorAll(`.react-flow__edge.${kind}`)]
    .find(element => element.getAttribute("data-id") === JSON.stringify([kind, from, to]));
  const event = (name, modifiers = {}) => new MouseEvent(name, { bubbles: true, cancelable: true, ...modifiers });
  const check = (condition, name) => { if (!condition) throw new Error(name); checks.push(name); };
  const keyboard = (key, shiftKey = false) => query(".studio-canvas").dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, shiftKey, bubbles: true, cancelable: true }));
  async function waitFor(condition) {
    for (let pass = 0; pass < 120; pass++) {
      if (await condition()) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error(`Timed out after ${checks.at(-1) ?? "start"}: ${query(".studio-notice")?.textContent ?? ""}`);
  }
  const agents = ["setup", "build", "review"].map(name => ({
    id: name, name, url: `https://chatgpt.com/c/${id}-${name}`, budget: 4
  }));
  const workflowReference = `https://chatgpt.com/space/${id}`;
  await run("add", { plan: {
    id, agents, concurrency: 2, name: "Graph fixture", reference: workflowReference,
    steps: [
      { id: "brief", title: "Auftrag lesen", agent: "setup", group: "paket", prompt: "Read the brief" },
      { id: "finish", title: "Abschluss prüfen", agent: "review", prompt: "Review result", needs: [{ step: "brief" }] }
    ]
  } });
  const chooser = query("#pipeline-select");
  await waitFor(() => [...chooser.options].some(option => option.value === id));
  chooser.value = id;
  chooser.dispatchEvent(new Event("change", { bubbles: true }));
  await waitFor(() => node("brief") && edge("dependency", "brief", "finish"));

  const palette = query('[aria-label="Chat-Auswahl"]');
  palette.value = "build";
  palette.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(resolve => requestAnimationFrame(resolve));
  node("brief").dispatchEvent(event("contextmenu", { clientX: 400, clientY: 260 }));
  await waitFor(() => query('.studio-menu') && button("Schritt einfügen", query('.studio-menu')));
  button("Schritt einfügen", query('.studio-menu')).click();
  await waitFor(() => query('dialog[open] [aria-label="Neue Reihenfolge"]')?.textContent.includes("build"));
  check(document.querySelectorAll('.react-flow__node-step').length === 2 && (await view()).config.steps.length === 2,
    "node context insertion uses the existing route preview without changing configuration before acceptance");
  query('dialog[open] [aria-label="Schließen"]').click();
  await waitFor(() => !query('dialog[open]'));
  const transfer = new DataTransfer();
  button("＋ Schritt").dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
  edge("dependency", "brief", "finish").querySelector(".react-flow__edge-interaction").dispatchEvent(
    new DragEvent("dragover", { dataTransfer: transfer, bubbles: true, cancelable: true, clientX: 550, clientY: 390 })
  );
  await waitFor(() => query(".studio-insertion-preview")?.textContent.includes("Auftrag lesen → build → Abschluss prüfen"));
  edge("dependency", "brief", "finish").querySelector(".react-flow__edge-interaction").dispatchEvent(
    new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true, clientX: 550, clientY: 390 })
  );
  await waitFor(() => query('dialog[open] [aria-label="Neue Reihenfolge"]')?.textContent.includes("build"));
  check(document.querySelectorAll(".react-flow__node-step").length === 2 && edge("dependency", "brief", "finish") &&
    (await view()).config.steps.length === 2, "chat drop previews the exact new order before changing configuration");
  button("In Entwurf einfügen", query("dialog[open]")).click();
  await waitFor(() => query(".studio-notice")?.textContent.includes("Auftrag lesen → build → Abschluss prüfen"));
  const newNode = [...document.querySelectorAll(".react-flow__node-step")].find(element => element.textContent.includes("build"));
  const added = newNode?.getAttribute("data-id");
  check(added && edge("dependency", "brief", added) && edge("dependency", added, "finish") &&
    (await view()).config.steps.length === 2, "installed graph drops a chat onto a dependency and previews the new route");

  function configure(fields) {
    const form = query("#studio-inspector-edit form");
    for (const [name, value] of Object.entries(fields)) form.elements[name].value = value;
    form.requestSubmit();
  }
  configure({ title: "Zwischenschritt", prompt: "Build change", group: "arbeit", budget: "6" });
  await waitFor(() => node(added)?.textContent.includes("Zwischenschritt"));
  node("finish").dispatchEvent(event("click"));
  await waitFor(() => query('#studio-inspector-edit [name="title"]')?.value === "Abschluss prüfen");
  configure({ group: "arbeit" });
  await waitFor(() => node("group:arbeit")?.textContent.includes("2 Schritte"));
  check(edge("dependency", "brief", added) && edge("dependency", added, "finish"),
    "graph moves selected steps into one group and changes no dependencies");

  node("group:arbeit").dispatchEvent(event("click"));
  await waitFor(() => query('#studio-inspector-edit [name="parent"]'));
  const groupForm = query("#studio-inspector-edit form");
  groupForm.elements.parent.value = "paket";
  groupForm.requestSubmit();
  await waitFor(() => node("group:paket")?.textContent.includes("3 Schritte"));

  node("group:arbeit").dispatchEvent(event("dblclick"));
  await waitFor(() => !node(added) && !node("finish"));
  check(Boolean(node("group:arbeit")) && Boolean(edge("dependency", "brief", added)), "collapsed group keeps its external dependency visible");
  node("group:arbeit").dispatchEvent(event("dblclick"));
  await waitFor(() => node(added) && node("finish"));
  node("finish").dispatchEvent(event("click"));
  await waitFor(() => query('#studio-inspector-edit [name="sourceValue"]'));
  check([...document.querySelectorAll('.studio-evidence a')].some(link => link.href === workflowReference) &&
    !(await view()).config.steps.find(step => step.id === "finish").reference,
    "selected step exposes its inherited workflow reference without copying it into step configuration");

  const source = query('#studio-inspector-edit [name="sourceValue"]');
  check([...source.options].some(option => option.value === "brief" && option.textContent.includes("setup")),
    "prompt source chooser identifies existing chats and groups without raw IDs");
  source.value = "brief";
  button("Quelle hinzufügen").click();
  await waitFor(() => edge("prompt", "brief", "finish"));

  node("group:paket").dispatchEvent(event("click"));
  await waitFor(() => query("#studio-inspector-edit h3")?.textContent === "Gruppe paket");
  button("Gruppe duplizieren", query("#studio-inspector-edit")).click();
  await waitFor(() => node("group:paket-kopie")?.textContent.includes("3 Schritte") && node("group:arbeit-kopie")?.textContent.includes("2 Schritte"));
  check(document.querySelectorAll(".react-flow__node-step").length === 6 && (await view()).config.steps.length === 2,
    "nested group duplication includes all children as draft configuration without copying runtime effects");
  keyboard("z");
  await waitFor(() => !node("group:paket-kopie") && document.querySelectorAll(".react-flow__node-step").length === 3);

  button("Ablauf speichern").click();
  await waitFor(async () => (await view()).revision === 2);
  const saved = await view();
  check(saved.config.agents.find(agent => agent.id === 'build').budget === 6 &&
    saved.config.agents.filter(agent => agent.id !== 'build').every(agent => agent.budget === 4) && saved.metrics.reserved === 0,
    "step inspector updates only its assigned chat budget through plan saving without consuming runtime budget");
  const before = node("brief").style.transform;
  query('[aria-label="Anordnung wechseln"]').click();
  await waitFor(() => node("brief").style.transform !== before ||
    node("finish").querySelector(".react-flow__handle-bottom"));
  keyboard("z");
  await waitFor(() => !!node("brief").querySelector(".react-flow__handle-right"));
  check(saved.config.steps.find(step => step.id === "finish").promptSources[0].step === "brief" &&
    (await view()).revision === 2 && edge("dependency", added, "finish"),
  "graph stores prompt links independently and layout undo preserves the plan revision");
  keyboard("z", true);
  await waitFor(() => !!node("brief").querySelector(".react-flow__handle-bottom"));
  keyboard("z");
  await waitFor(() => !!node("brief").querySelector(".react-flow__handle-right"));
  keyboard("y");
  await waitFor(() => !!node("brief").querySelector(".react-flow__handle-bottom"));
  keyboard("z");
  await waitFor(() => !!node("brief").querySelector(".react-flow__handle-right"));
  check((await view()).revision === 2, "keyboard undo and redo follow conventional direction and do not execute workflow actions");

  await run("control", { status: "READY" });
  const { ticket } = await run("reserve", { revision: 2, step: "brief" });
  await run("begin", { ticket, observation: {
    bindingKey: ticket, conversationUrl: agents[0].url, status: "READY", observedAt: Date.now(), model: "fixture-model", effort: "medium"
  } });
  await run("delivery", { ticket, outcome: "SENT", proof: "synthetic outgoing message verified" });
  await waitFor(() => node("brief")?.textContent.includes("Unbekannt"));
  check(!node("brief").querySelector('[data-tone="active"]'), "a delivered message without fresh observation is explicitly unknown, never simulated live activity");
  await run("result", { ticket, outcome: "SUCCESS", proof: "synthetic result verified", output: { text: "Approved brief" } });
  await waitFor(() => node("brief")?.textContent.includes("Abgeschlossen"));
  const peer = window.open(location.href, "_blank");
  if (!peer) throw new Error("Could not open a second extension tab for graph reload");
  try {
    await waitFor(() => Boolean(peer.VisualWorkflow) && [...peer.document.querySelectorAll("#pipeline-select option")].some(option => option.value === id));
    const selector = peer.document.getElementById("pipeline-select");
    selector.value = id;
    selector.dispatchEvent(new peer.Event("change", { bubbles: true }));
    await waitFor(() => peer.document.querySelector('[data-id="brief"]')?.textContent.includes("Abgeschlossen") &&
      peer.document.querySelector(`[data-id="${added}"]`)?.textContent.includes("Zwischenschritt"));
    check(true, "installed graph persists confirmed status and applied configuration across reload");
  } finally { peer.close(); }
  node(added).dispatchEvent(event("click"));
  await waitFor(() => query('#studio-inspector-edit [name="title"]')?.value === "Zwischenschritt");
  return { checks, graphId: id };
})();
