const { conversation } = require("./conversation");
const { Speech, noTranscript } = require("./speech");
const { readMessage, IncompleteResponseError } = require("./chat-stream");
const { quickInstructions: instructions } = require("./realtime");
const {
  tool,
  validate,
  maxSteps,
  InvalidPlan,
  UnsupportedCommand,
  LocalCommands,
  oneAtATime,
  repeats,
} = require("./commands");
const { View, desktopTool } = require("./zoom");

// Changed here: enough for a long task. The connector ends one that goes in circles.
const rounds = 80;
// This check only adds a hint to the displayed answer. Some gateways leave
// a closing tool tag and an extra brace after the JSON. Never dispatch it.
function desktopAsText(content) {
  const text = content.trim();
  if (!text.startsWith("{") && !text.startsWith("<tool_call>")) return false;
  try {
    const plan = JSON.parse(
      text.replace(/^<tool_call>/, "").replace(/}}?\s*<\/tool_call>$/, "}"),
    );
    if (Object.keys(plan).length !== 1) return false;
    validate(plan.steps);
    return true;
  } catch {
    return false;
  }
}

// A rejected request can quote the Authorization header, for example when the
// key contains a line break. Match only known causes. Never show the raw error.
function requestFailure(error) {
  if (error?.name === "TimeoutError") return "{provider} timed out. Try again.";
  if (error instanceof IncompleteResponseError)
    return "The response from {provider} ended early. Check your connection.";
  switch (error?.cause?.code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "Could not resolve {provider}. Check your network and DNS.";
    case "ECONNREFUSED":
      return "The {provider} connection was refused. Check your network or proxy settings.";
    case "ENETUNREACH":
    case "EHOSTUNREACH":
    case "ENETDOWN":
    case "ETIMEDOUT":
    case "UND_ERR_CONNECT_TIMEOUT":
      return "Could not reach {provider}. Check your network or proxy settings.";
    case "CERT_NOT_YET_VALID":
    case "CERT_HAS_EXPIRED":
    case "CERT_REVOKED":
    case "CERT_UNTRUSTED":
    case "CERT_REJECTED":
    case "CERT_SIGNATURE_FAILURE":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "UNABLE_TO_GET_ISSUER_CERT":
    case "UNABLE_TO_GET_ISSUER_CERT_LOCALLY":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "ERR_TLS_CERT_ALTNAME_INVALID":
      return "Could not verify the {provider} server certificate. Check your device clock or contact your network administrator.";
    default:
      return "{provider} request failed. Check your network and API key.";
  }
}

// Weaker models lose track and do the same thing until the rounds run out.
// Skipping a few songs takes the same click too, so allow some. One button
// after another, with nothing in between, can be a year in a calendar. So can
// the same value in one cell after another.
const mostRepeats = 5,
  mostInARow = 12;
const movesOn = ([step, key, ...more]) =>
  step?.action === "type" &&
  key?.action === "press" &&
  /^(?:tab|down|right)$/.test(key.text) &&
  !more.length;
const unsure =
  "Opensky did the first part, but can’t tell if it’s finished. Check the screen, then ask for the next step.";
const leavesTraces = ({ action }) => /click|^type$/.test(action);
// What the history says about a request that never got its answer.
const interrupted =
  "The user interrupted this before it was finished. Some of it may be done. Continue it only if the next request is about it.";
class ChatCompletions {
  constructor(key, callbacks, request = fetch) {
    Object.assign(this, callbacks);
    this.shortcuts ??= new LocalCommands();
    this.key = key;
    this.request = request;
    this.history = [];
    this.rate = this.constructor.rate;
    this.speech = new Speech(
      () => {
        this.interrupt();
        this.status("Listening…");
      },
      (audio, pending) => this.ask(null, audio, pending),
      this.prepare,
      this.rate,
      this.working,
    );
  }
  audio(data) {
    if (this.closed) return;
    this.speech.push(data);
  }
  async ask(text, audio, pending) {
    if (this.closed) return;
    this.turn?.abort();
    const { label } = this.constructor;
    const endpoint = this.constructor.endpoint ?? this.endpoint;
    const turn = pending?.controller ?? new AbortController();
    this.turn = turn;
    try {
      if (audio && this.speech.recognize) {
        this.arm();
        this.status("Transcribing locally…");
        text = await this.speech.transcript(audio, turn.signal, pending);
        if (turn.signal.aborted) return;
        if (!text) return noTranscript(this, pending);
        text = this.whole(text, pending?.span);
        this.partial?.(text);
        const workflow = this.workflow?.(text);
        if (workflow) {
          const result = await workflow;
          if (!turn.signal.aborted) this.done(result);
          return;
        }
        const step = this.shortcuts.match(text, this.language);
        const numbered = this.numbers?.(text);
        if (numbered) {
          const result = await numbered;
          if (!turn.signal.aborted) this.done(result);
          return;
        }
        if (step) {
          const result = await this.act(validate([step]), true);
          if (turn.signal.aborted) return;
          this.shortcuts.completed(step);
          this.done(result || "Done · " + text);
          return;
        }
        if (this.point && (await this.point(text))) {
          if (!turn.signal.aborted) this.done("Marked");
          return;
        }
        if (turn.signal.aborted) return;
        audio = null;
      }
      // “I meant green” about unfinished work asks for that work, not an answer.
      const dialogue =
        !audio &&
        this.history.at(-1)?.content !== interrupted &&
        conversation(text, this.history, this.preferences);
      const messages = dialogue || [
        { role: "system", content: instructions + "\n" + this.preferences },
        ...this.history,
      ];
      const prompt = audio
        ? {
            type: "input_audio",
            input_audio: { format: "wav", data: audio.split(",")[1] },
          }
        : { type: "text", text };
      this.unfinished = { text };
      this.opening = pending?.span && { text, to: pending.span.to };
      const seen = new Set();
      const view = new View(this);
      const past = [];
      let box, correctionRound, shown = "", renewed = 0;
      for (let i = 0; i < rounds; i++) {
        // A correction keeps the original screen binding and input baseline.
        if (i !== correctionRound) this.arm();
        if (!dialogue && i !== correctionRound) {
          if (i) await this.handsFree?.(turn.signal);
          this.status("Looking…");
          let shot;
          for (let tries = 0; !shot; tries++)
            try {
              shot = await view.read(() => !turn.signal.aborted, box);
              if (turn.signal.aborted) return;
            } catch (error) {
              // Changed here: a picture that failed is taken again, as a whole one.
              if (turn.signal.aborted) return;
              if (tries >= 2 || !this.goOn) throw error;
              box = undefined;
              await new Promise((resolve) => setTimeout(resolve, 250));
            }
          const { image: url, hint, prompt: mode } = shot;
          shown = url;
          // Changed here: the same screen at its own size, for the text reader on
          // this computer. The connector takes it out, the model never gets it.
          const sharp = await this.sharper?.(url);
          if (turn.signal.aborted) return;
          const content = [
            i
              ? {
                  type: "text",
                  text: mode || "Updated screen after your actions.",
                }
              : prompt,
            ...(hint ? [{ type: "text", text: hint }] : []),
            // Changed here: what is open, for a model on this computer only.
            ...[this.windowsNow?.()].filter(Boolean).map((text) => ({ type: "text", text })),
            { type: "image_url", image_url: { url, ...sharp } },
          ];
          messages.push({ role: "user", content });
        }
        this.status("Thinking…");
        // Changed here: the camera goes on while the model thinks. When the screen is
        // another one by now, the question about the old one is dropped and asked
        // anew with the new picture. Nothing was sent for it yet.
        const drop = new AbortController(),
          watching = new AbortController();
        let overtaken = false;
        if (this.watch && !dialogue && !box && i !== correctionRound && renewed < 2)
          void this.watch(shown, AbortSignal.any([turn.signal, watching.signal])).then(
            (other) => {
              if (!other || watching.signal.aborted) return;
              overtaken = true;
              drop.abort();
            },
            () => {},
          );
        const requestSignal = AbortSignal.any([
          turn.signal,
          drop.signal,
          AbortSignal.timeout(90000),
        ]);
        let message;
        try {
        const res = await this.request(endpoint, {
          method: "POST",
          redirect: "error",
          signal: requestSignal,
          headers: {
            ...(this.key ? { Authorization: "Bearer " + this.key } : {}),
            "Content-Type": "application/json",
            ...this.constructor.headers,
          },
          body: JSON.stringify({ ...this.payload(messages, dialogue), ...(renewed ? { renewed: true } : {}) }),
        }).catch((e) => {
          throw Error(this.failure(e));
        });
        if (!res.ok)
          throw Error(
            {
              401: "Check your " + label + " API key.",
              402: label + " needs more credits.",
              429: label + " rate limit reached. Try again shortly.",
            }[res.status] ||
              label +
                " returned " +
                res.status +
                // From 500 on it's the server that failed, not the request.
                (res.status < 500 ? ". Check model availability." : "."),
          );
        message = await this.read(
          res,
          requestSignal,
          (partial) => {
            if (!turn.signal.aborted) this.status(partial);
          },
          label,
        );
        } catch (error) {
          if (!overtaken || turn.signal.aborted) throw error;
          messages.pop();
          renewed++;
          i--;
          continue;
        } finally {
          watching.abort();
        }
        if (turn.signal.aborted) return;
        renewed = 0;
        if (!message) throw Error("No response from " + label + ".");
        if (!message.tool_calls?.length) {
          if (typeof message.content !== "string" || !message.content.trim())
            throw Error("No answer from this model.");
          this.unfinished = this.opening = null;
          this.remember(text, message.content);
          let answer = message.content;
          if (!dialogue && desktopAsText(answer)) {
            const hint =
              "These steps came back as text and didn’t run. Choose a model that supports native tool calls.";
            answer += "\n\n" + (this.tr?.(hint) ?? hint);
          }
          this.done(answer);
          return;
        }
        const [call, ...others] = message.tool_calls;
        for (const each of message.tool_calls) {
          if (dialogue || !each?.id || each.function?.name !== tool.name)
            throw Error("Unsupported tool request.");
          if (typeof each.id !== "string" || seen.has(each.id))
            throw Error("Paused · Duplicate tool request.");
          seen.add(each.id);
        }
        let parsed;
        try {
          parsed = JSON.parse(call.function.arguments);
        } catch {
          throw Error("Invalid tool arguments from " + label + ".");
        }
        let next, unknown;
        try {
          next = view.resolve(parsed?.steps);
        } catch (error) {
          // Changed here: a program that isn't there is no reason to end the task.
          // The model hears which names exist and chooses again.
          if (error instanceof UnsupportedCommand)
            unknown = this.goOn?.(error, parsed?.steps);
          if (
            !unknown &&
            (correctionRound !== undefined || !(error instanceof InvalidPlan))
          )
            throw error;
          // Discard even a string that looks like steps. Only a fresh
          // tool call can supply actions, within the same round limit.
          if (!unknown) correctionRound = i + 1;
          const size = box ? "one step" : `1 to ${maxSteps} steps`;
          const reason = error.hint ? ` ${error.message}. ${error.hint}` : "";
          if (unknown) next = { box: undefined, steps: [] };
          else messages.at(-1).content.push({
            type: "text",
            text: `Nothing ran in your last call.${reason} Do not repeat earlier actions. Send a steps array with ${size} in the next desktop call, or answer in text if no action is needed.`,
          });
          if (!unknown) continue;
        }
        box = next.box;
        const steps = view.forComparison(next.steps ?? []);
        const same = (before) => repeats(before, steps);
        const known = past.filter(same).length;
        const inARow =
          (movesOn(steps) ||
            (steps.length === 1 && steps[0].action === "click")) &&
          past.slice(-known).every(same);
        // Changed here: the connector on this computer knows by itself when a request
        // goes in circles, and looks for another way instead of ending it.
        if (!this.goOn && known >= (inARow ? mostInARow : mostRepeats)) {
          this.unfinished = null;
          this.remember(text, unsure);
          return this.done(this.tr?.(unsure) ?? unsure);
        }
        let result = "Read only. No input sent.";
        if (unknown) result = unknown;
        else if (!box && (await this.handsFree?.(turn.signal)))
          result =
            "Input was withheld. Nothing ran, because the person used the computer meanwhile. Decide again on the new picture.";
        else if (!box)
          try {
            this.opening = null;
            result = await view.act(next.steps);
          } catch (error) {
            // Changed here: the page moved on under a chosen input, or the input
            // repeats one without effect. The model hears it and decides
            // again on a new picture, within the same round limit. Taking
            // over, Stop and an unanswered question still end the task.
            const why = !turn.signal.aborted && this.goOn?.(error);
            if (!why) throw error;
            result = why;
          }
        if (turn.signal.aborted) return;
        // Scrolling on is no sign of trouble. One more item in the cart is.
        if (!view.unsent && steps.some(leavesTraces)) past.push(steps);
        messages.at(-1).content.splice(1);
        messages.push(
          message,
          {
            role: "tool",
            tool_call_id: call.id,
            content: result || "Executed",
          },
          ...others.map(({ id }) => ({
            role: "tool",
            tool_call_id: id,
            content: oneAtATime,
          })),
        );
      }
      throw Error("Paused after " + rounds + " steps.");
    } catch (e) {
      if (turn.signal.aborted) return;
      this.fail(
        e?.name === "TimeoutError" || e instanceof IncompleteResponseError
          ? this.failure(e)
          : e.message,
      );
    }
  }
  // Services with another request format replace these two.
  payload(messages, dialogue) {
    const { name, description, parameters } = desktopTool(this);
    return {
      model: this.model,
      ...(this.constructor.stream ? { stream: true } : {}),
      messages,
      tools: dialogue
        ? undefined
        : [{ type: "function", function: { name, description, parameters } }],
      ...this.options?.(),
    };
  }
  read(...args) {
    return readMessage(...args);
  }
  failure(error) {
    const text = requestFailure(error);
    const values = { provider: this.constructor.label };
    return (
      this.tr?.(text, values) ?? text.replace("{provider}", values.provider)
    );
  }
  remember(text, answer) {
    this.history = [
      ...this.history,
      { role: "user", content: text || "Previous spoken request" },
      { role: "assistant", content: answer },
    ].slice(-8);
  }
  // Changed here: a request starts as soon as a sentence sounds finished. What somebody
  // adds within a moment belongs to it, as long as nothing was done for it yet. A
  // word that means something of its own, like stop, never does.
  whole(text, span) {
    const first = this.opening;
    this.opening = null;
    if (!first || !span || span.from - first.to > 2200 || this.speech.complete?.(text) || this.alone?.(text)) return text;
    const [asked, then] = this.history.slice(-2);
    if (then?.content === interrupted && asked.content === first.text) this.history = this.history.slice(0, -2);
    return first.text + " " + text;
  }
  interrupt() {
    // “No, make it green” only makes sense next to the request it corrects.
    if (this.unfinished) this.remember(this.unfinished.text, interrupted);
    this.unfinished = null;
    this.turn?.abort();
    this.speech.reset();
    this.cancel();
  }
  close() {
    this.closed = true;
    this.turn?.abort();
    this.speech.reset();
    this.history = [];
    this.unfinished = null;
  }
  fail(message) {
    if (this.closed) return;
    // Changed here: an error ends the request, not the conversation.
    if (this.rest?.(message)) return;
    this.close();
    this.error(message);
  }
}
module.exports = ChatCompletions;
