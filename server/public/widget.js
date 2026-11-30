(() => {
  const origin = new URL(document.currentScript.src).origin;
  const b = document.createElement("button");
  b.textContent = "Ask for a quote";
  Object.assign(b.style, {
    position: "fixed",
    bottom: "24px",
    right: "24px",
    padding: "16px",
    border: "0",
    borderRadius: "24px",
    background: "#b45309",
    color: "white",
    zIndex: 2147483646,
    cursor: "pointer",
  });
  b.setAttribute("aria-expanded", "false");
  const frame = document.createElement("iframe");
  frame.src = origin + "/embed";
  frame.title = "Smart Quote Bot";
  Object.assign(frame.style, {
    display: "none",
    position: "fixed",
    bottom: "84px",
    right: "20px",
    width: "min(380px, calc(100vw - 40px))",
    height: "min(540px, calc(100vh - 120px))",
    border: "1px solid #ddd",
    borderRadius: "20px",
    zIndex: 2147483646,
    background: "white",
  });
  b.onclick = () => {
    const open = frame.style.display === "none";
    frame.style.display = open ? "block" : "none";
    b.setAttribute("aria-expanded", String(open));
    b.textContent = open ? "Close quote chat" : "Ask for a quote";
  };
  document.body.append(frame, b);
})();
