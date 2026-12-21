// Run in the built layout fixture (example/tiny-stack.json) by check.sh, after boxes.js and the page script, with every commit diff open:
// logs the viewport, the widest the page scrolls, and every file box (boxes.js) into <pre id="tiny">.
document.querySelectorAll("details").forEach(d => d.open = true);
const pre = document.createElement("pre"); pre.id = "tiny";
pre.textContent = JSON.stringify({ vw: document.documentElement.clientWidth, docScroll: document.documentElement.scrollWidth, boxes: measureBoxes() });
document.body.append(pre);
