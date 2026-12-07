import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let endpoint;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(async () => {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

function post(body, signal) {
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal,
  });
}

for (const [text, topic] of [
  ["Когда будет доставка?", "delivery"],
  ["Какая цена заказа?", "pricing"],
  ["У меня вопрос по заказу", "other"],
]) {
  test(`returns a ready draft for ${topic}`, async () => {
    const response = await post(JSON.stringify({ text }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "ready",
      topic,
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

for (const [description, body] of [
  ["empty body", ""],
  ["malformed JSON", '{"text":'],
  ["null body", "null"],
  ["missing text", "{}"],
  ["non-string text", '{"text":42}'],
  ["empty text", '{"text":""}'],
  ["whitespace-only text", JSON.stringify({ text: " \n\t " })],
]) {
  test(`rejects ${description}`, async () => {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { status: "invalid_input" });
  });
}

for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`returns manual review for ${marker}`, async () => {
    // У сервера таймаут 300 мс. Оставляем запас на нагрузку и HTTP.
    const response = await post(JSON.stringify({ text: marker }), AbortSignal.timeout(700));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
}
