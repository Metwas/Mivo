import { render } from "solid-js/web";
import App from "./App";
import { DesktopTitlebar } from "./components/DesktopTitlebar";
import { FileDialog } from "./components/FileDialog";
import { ServerDialog } from "./components/ServerDialog";
import { UpdateManager } from "./components/UpdateManager";
import { installFileDialogBridge } from "./lib/fileDialog";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
       throw new Error("Root element not found");
}

installFileDialogBridge();

render(
       () => (
              <>
                     <App />
                     <DesktopTitlebar />
                     <ServerDialog />
                     <FileDialog />
                     <UpdateManager />
              </>
       ),
       root,
);
