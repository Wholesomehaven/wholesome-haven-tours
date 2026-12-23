import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/welcome")({
  component: function WelcomeLayout() {
    return <Outlet />;
  },
});
