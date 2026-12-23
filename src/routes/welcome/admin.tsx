import { createFileRoute } from "@tanstack/react-router";
import { IntakeAdmin } from "@/components/welcome/intake-admin";

export const Route = createFileRoute("/welcome/admin")({
  component: IntakeAdmin,
  head: () => ({
    meta: [{ title: "Family intakes | Wholesome Haven" }],
  }),
});
