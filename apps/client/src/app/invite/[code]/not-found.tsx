import ErrorScreen from "@ai/components/error-screen";

export default function InviteNotFound() {
  return (
    <ErrorScreen details="We couldn't find a room for that invite link. Check the code and try again." />
  );
}
