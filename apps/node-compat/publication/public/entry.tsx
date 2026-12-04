import { createRoot } from "remix/component";

import { Viewer } from "./viewer.tsx";

// The static page shell (publication/build.ts) renders this element with a loading message and a
// noscript explanation; the viewer replaces that content once the module runs.
let container = document.getElementById("dashboard");
if (container === null) throw new Error("The page has no #dashboard element to render into.");
container.replaceChildren();

let root = createRoot(container);
root.addEventListener("error", event => {
    console.error(event.error);
    root.dispose();
    let message = document.createElement("p");
    message.setAttribute("role", "alert");
    message.textContent =
        "The compatibility dashboard failed to render. Reload the page to try again.";
    container.replaceChildren(message);
});
// No <base> element: the snapshot sits beside the page, wherever the site is deployed.
root.render(<Viewer snapshotUrl={new URL("snapshot.json", document.baseURI).href} />);
