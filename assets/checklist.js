(() => {
  "use strict";

  const form = document.getElementById("station-checklist");
  const printFields = Array.from(form.querySelectorAll("[data-print-for]"), output => ({
    output,
    input: document.getElementById(output.dataset.printFor),
  }));

  function preparePrint() {
    for (const { output, input } of printFields) {
      const value = input instanceof HTMLSelectElement
        ? input.selectedOptions[0].textContent
        : input.value;
      output.textContent = value.trim();
    }
  }

  form.addEventListener("submit", event => event.preventDefault());
  function printChecklist() {
    if (!form.reportValidity()) return;
    preparePrint();
    window.print();
  }
  document.querySelectorAll("[data-print-checklist]").forEach(button => {
    button.addEventListener("click", printChecklist);
  });
  window.addEventListener("beforeprint", preparePrint);
  preparePrint();
  document.documentElement.classList.add("checklist-ready");
})();
