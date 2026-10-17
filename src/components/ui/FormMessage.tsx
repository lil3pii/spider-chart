type Props = { kind: "error" | "success"; children: string };

/** Status is conveyed by text and role, never by color alone (REQ-UI-03). */
export function FormMessage({ kind, children }: Props) {
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`font-medium ${kind === "error" ? "text-danger" : "text-success"}`}>
      {children}
    </p>
  );
}
