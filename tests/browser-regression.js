window.pptTestUpload = async function (inputId, name, content, type) {
  const input = document.getElementById(inputId),
    dt = new DataTransfer();
  dt.items.add(new File([content], name, { type }));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 250));
};
window.pptTestDrag = async function () {
  const s = document.querySelector(".slide.active");
  if (s.querySelector(".item")) throw Error("Start with a blank test project");
  await pptTestUpload(
    "img-upload-input",
    "A.svg",
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700"><rect width="1000" height="700" fill="blue"/></svg>',
    "image/svg+xml",
  );
  const a = s.querySelector(".custom-img");
  document.querySelector("#selected-media-fill-btn").click();
  await new Promise((r) => setTimeout(r, 30));
  await pptTestUpload(
    "img-upload-input",
    "B.svg",
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250"><rect width="400" height="250" fill="red"/></svg>',
    "image/svg+xml",
  );
  const b = s.querySelector(".custom-img");
  const before = +getComputedStyle(b).zIndex;
  const rect = b.getBoundingClientRect(),
    x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  b.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, clientX: x, clientY: y }),
  );
  document.dispatchEvent(
    new MouseEvent("mousemove", {
      bubbles: true,
      clientX: x + 70,
      clientY: y + 20,
    }),
  );
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 60));
  const r = b.getBoundingClientRect();
  return {
    before,
    after: +getComputedStyle(b).zIndex,
    background: +getComputedStyle(a).zIndex,
    visible:
      document
        .elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        .find((e) => e.matches(".custom-img,.fullscreen-cover")) === b &&
      Number(getComputedStyle(b).zIndex) > Number(getComputedStyle(a).zIndex),
    moved: Math.abs(r.x - rect.x - 70) < 1 && Math.abs(r.y - rect.y - 20) < 1,
  };
};
window.pptTestRenumber = async function () {
  const s = document.querySelector(".slide.active");
  s.dataset.testIdentity = "keep";
  document.querySelector("#add-page-btn").click();
  document.querySelector("#add-page-btn").click();
  const pages = [
    ...document.querySelectorAll("#presentation-container>.slide"),
  ];
  for (const [i, name] of ["第 9 页", "第 2 页", "第 9 页"].entries()) {
    document.querySelector(`#page-list [data-page="${i}"]`).click();
    document.querySelector("#inspector [data-do=pageName]").click();
    const form = document.querySelector("#modal form");
    form.querySelector("[name=val]").value = name;
    form.requestSubmit();
    await new Promise((r) => setTimeout(r, 40));
  }
  document.querySelector("[data-do=pageMenu]").click();
  const before = pages.map((p) => p);
  const btn = document.querySelector("#renumber-pages-btn");
  if (!btn) return { exists: false, pass: false };
  btn.click();
  return {
    exists: true,
    pass: pages.every((p, i) => p.dataset.pageName === `第 ${i + 1} 页`),
    sameOrder: before.every(
      (p, i) =>
        document.querySelectorAll("#presentation-container>.slide")[i] === p,
    ),
    preserved: !!document.querySelector("[data-test-identity=keep]"),
    names: pages.map((p) => p.dataset.pageName),
  };
};
