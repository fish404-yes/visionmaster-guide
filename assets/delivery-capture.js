(() => {
  "use strict";

  const transferType = "application/x-vm-delivery-capture";

  function mount({ urlFor, collect, editNote, remove, place, destinations, onError }) {
    const panel = document.querySelector("#delivery-captures");
    const toggle = document.querySelector("#toggle-captures");
    const pasteTarget = document.querySelector("#capture-paste-target");
    const input = document.querySelector("#capture-files");
    const list = document.querySelector("#capture-list");
    const itemTemplate = document.querySelector("#capture-item-template");
    const instructions = document.querySelector("#capture-instructions");
    const dialog = document.querySelector("#capture-destination");
    const dialogImage = dialog.querySelector(".capture-preview");
    const picker = document.querySelector("#capture-card-picker");
    const dialogError = document.querySelector("#capture-assignment-error");
    let selectedCapture;

    function setOpen(open) {
      panel.hidden = !open;
      panel.parentElement.classList.toggle("has-captures", open);
      toggle.setAttribute("aria-expanded", String(open));
    }

    function openDestination(entry) {
      const { options, active } = destinations();
      picker.replaceChildren(...options.map(({ label, id }) => new Option(label, id)),
        new Option("新建图文卡", ""));
      if (options.some(option => option.id === active)) picker.value = active;
      selectedCapture = entry.id;
      dialogError.textContent = "";
      dialogImage.src = urlFor(entry.image);
      dialog.showModal();
    }

    function render(entries, pasteOrigin) {
      const focused = document.activeElement;
      const editing = list.contains(focused) && focused.matches("textarea") ? focused : null;
      const rows = entries.map((entry, index) => {
        const row = itemTemplate.content.firstElementChild.cloneNode(true);
        row.dataset.captureId = entry.id;
        const thumbnail = row.querySelector(".capture-thumbnail");
        const image = thumbnail.querySelector("img");
        image.src = urlFor(entry.image);
        image.alt = `待整理截图 ${index + 1}`;
        thumbnail.addEventListener("dragstart", event => {
          event.dataTransfer.setData(transferType, entry.id);
          event.dataTransfer.effectAllowed = "move";
        });
        const note = row.querySelector("textarea");
        note.value = entry.note;
        note.setAttribute("aria-label", `第 ${index + 1} 张截图的随手记`);
        note.addEventListener("input", () => editNote(entry, note.value));
        row.querySelector(".capture-place").addEventListener("click", () => openDestination(entry));
        row.querySelector(".capture-remove").addEventListener("click", () => {
          if (window.confirm("移除这张待整理截图和随手记？")) {
            remove(entry);
            pasteTarget.focus({ preventScroll: true });
          }
        });
        return row;
      }).reverse();
      list.replaceChildren(...rows);
      toggle.textContent = entries.length ? `待整理截图（${entries.length}）` : "待整理截图";
      instructions.hidden = entries.length === 0;
      if (rows.length && pasteOrigin === focused && (editing || focused === pasteTarget) && !dialog.open) {
        rows[0].querySelector("textarea").focus({ preventScroll: true });
        list.scrollTop = 0;
      } else if (editing) {
        const row = rows.find(item => item.dataset.captureId === editing.closest("li").dataset.captureId);
        const note = row?.querySelector("textarea");
        note?.focus({ preventScroll: true });
        note?.setSelectionRange(editing.selectionStart, editing.selectionEnd);
      }
    }

    function wireTargets(host) {
      host.addEventListener("dragover", event => {
        const target = event.target.closest("[data-capture-step]");
        if (!target || !event.dataTransfer.types.includes(transferType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        target.dataset.captureOver = "";
      });
      host.addEventListener("dragleave", event => {
        const target = event.target.closest("[data-capture-over]");
        if (target && !target.contains(event.relatedTarget)) delete target.dataset.captureOver;
      });
      host.addEventListener("drop", event => {
        const target = event.target.closest("[data-capture-step]");
        const captureId = event.dataTransfer.getData(transferType);
        if (!target || !captureId) return;
        event.preventDefault();
        delete target.dataset.captureOver;
        const error = place(captureId, target.dataset.captureStep);
        if (error) onError(error);
      });
    }

    toggle.addEventListener("click", () => {
      setOpen(panel.hidden);
      if (!panel.hidden) pasteTarget.focus();
    });
    pasteTarget.addEventListener("click", event => {
      if (!event.target.closest("button")) pasteTarget.focus();
    });
    document.querySelector("#choose-capture-files").addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      collect(input.files);
      input.value = "";
      pasteTarget.focus();
    });
    pasteTarget.addEventListener("dragover", event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      pasteTarget.dataset.drag = "true";
    });
    pasteTarget.addEventListener("dragleave", event => {
      if (!pasteTarget.contains(event.relatedTarget)) delete pasteTarget.dataset.drag;
    });
    pasteTarget.addEventListener("drop", event => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      delete pasteTarget.dataset.drag;
      collect(event.dataTransfer.files);
      pasteTarget.focus();
    });
    list.addEventListener("dragend", () => {
      for (const target of document.querySelectorAll("[data-capture-over]")) delete target.dataset.captureOver;
    });
    dialog.addEventListener("submit", event => {
      if (event.submitter?.value === "cancel") return;
      event.preventDefault();
      const error = place(selectedCapture, picker.value);
      if (error) {
        dialogError.textContent = error;
        return;
      }
      dialog.close();
      pasteTarget.focus({ preventScroll: true });
    });
    dialog.addEventListener("close", () => dialogImage.removeAttribute("src"));

    return {
      render, setOpen, wireTargets,
      handlesPaste: target => !panel.hidden && (panel.contains(target) || target === toggle),
      showToggle: visible => { toggle.hidden = !visible; },
    };
  }

  window.VM_DELIVERY_CAPTURE = { mount };
})();
