export type Role = "admin" | "operator" | "technician";
export type Permission = "configure" | "publish" | "operate" | "acknowledge" | "engineering";
export interface Identity {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  privilegedActive?: boolean;
  locked?: boolean;
  generation?: number;
  source: "mock" | "service";
}
