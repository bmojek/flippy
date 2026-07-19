import "server-only";

export async function sendPush(title: string, message: string, url: string) {
  const token = process.env.PUSHOVER_APP_TOKEN;
  const user = process.env.PUSHOVER_USER_KEY;
  if (!token || !user)
    throw new Error("Brak PUSHOVER_APP_TOKEN lub PUSHOVER_USER_KEY.");

  const response = await fetch("https://api.pushover.net/1/messages.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, user, title, message, url }),
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error(
      `Pushover odpowiedział kodem ${response.status}: ${await response.text()}`,
    );
}
