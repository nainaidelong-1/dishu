import { invoke } from "@tauri-apps/api/core";

export interface AssociationStatus {
  supported: boolean;
  registered: boolean;
  executable: string;
  registeredExecutable: string | null;
}
export interface IntegrationRuntime {
  status(): Promise<AssociationStatus>;
  register(): Promise<AssociationStatus>;
  unregister(): Promise<AssociationStatus>;
  openDefaultSettings(): Promise<void>;
}
const unsupported = () => Promise.reject(new Error("文件关联仅在 Windows 桌面版可用"));
export function createIntegrationRuntime(kind: "tauri" | "browser"): IntegrationRuntime {
  if (kind === "browser") return {
    status: async () => ({ supported: false, registered: false, executable: "", registeredExecutable: null }),
    register: unsupported,
    unregister: unsupported,
    openDefaultSettings: unsupported,
  };
  return {
    status: () => invoke("association_status"),
    register: () => invoke("register_file_associations"),
    unregister: () => invoke("unregister_file_associations"),
    openDefaultSettings: () => invoke("open_default_apps_settings"),
  };
}
