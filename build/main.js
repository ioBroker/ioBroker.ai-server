"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);
var __privateWrapper = (obj, member, setter, getter) => ({
  set _(value) {
    __privateSet(obj, member, value, setter);
  },
  get _() {
    return __privateGet(obj, member, getter);
  }
});
var import_node_os = require("node:os");
var import_node_path = require("node:path");
var utils = __toESM(require("@iobroker/adapter-core"));
var import_device_management = require("./lib/device-management");
var import_endpoint = require("./lib/endpoint");
var import_keep_loaded = require("./lib/keep-loaded");
var import_models = require("./lib/models");
var import_objects = require("./lib/objects");
var import_ollama_client = require("./lib/ollama-client");
var import_pending_results = require("./lib/pending-results");
var import_queue = require("./lib/queue");
var import_requests = require("./lib/requests");
var import_usage = require("./lib/usage");
var import_usedResources = require("./lib/usedResources");
var _client, _connected, _unloading, _retryTimer, _monitorTimer, _monitorRunning, _subscribed, _models, _refreshQueue, _pulling, _queue, _pendingChats, _status, _version, _stateChats, _lastUsed, _lastCleanup, _keepLoadedPaused, _keepLoadedRetryAt, _AiServer_instances, handleCommand_fn, requestTimeoutMs_fn, modelBackend_fn, getBaseUrl_fn, endpointInfo_fn, checkDocker_fn, waitForOllama_fn, onConnected_fn, monitor_fn, onDisconnected_fn, stopMonitor_fn, requireClient_fn, refreshModels_fn, syncModels_fn, updateLoaded_fn, findModelId_fn, markUsed_fn, noteUse_fn, deleteModel_fn, deleteUnusedModels_fn, setLoaded_fn, keptModel_fn, keepDefaultLoaded_fn, ensureDefaultModel_fn, startPull_fn, pull_fn, requestDefaults_fn, chat_fn, chatAnswer_fn, generate_fn, runRequest_fn, chatFromStates_fn, onQueueChange_fn, loadedModels_fn, setStatus_fn, setError_fn, reportError_fn;
const RETRY_MIN_MS = 2e3;
const RETRY_MAX_MS = 3e4;
const WAIT_INFO_AFTER_MS = 6e4;
const MONITOR_INTERVAL_MS = 3e4;
const PROBE_TIMEOUT_MS = 5e3;
const PULL_PROGRESS_INTERVAL_MS = 1e3;
const CLEANUP_INTERVAL_MS = 60 * 6e4;
const MAX_RESULT_WAIT_MS = 25e3;
const KEEP_RESULT_MS = 10 * 6e4;
const KEEP_LOADED_RETRY_MS = 10 * 6e4;
function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}
function getModel(message) {
  const model = message && typeof message === "object" ? message.model : void 0;
  if (typeof model !== "string" || !model.trim()) {
    throw new Error('The message has to name the model, e.g. { model: "qwen3:4b" }');
  }
  return model.trim();
}
class AiServer extends utils.Adapter {
  constructor(options = {}) {
    super({
      ...options,
      name: "ai-server"
    });
    __privateAdd(this, _AiServer_instances);
    __privateAdd(this, _client, null);
    __privateAdd(this, _connected, false);
    __privateAdd(this, _unloading, false);
    __privateAdd(this, _retryTimer);
    __privateAdd(this, _monitorTimer);
    __privateAdd(this, _monitorRunning, false);
    __privateAdd(this, _subscribed, false);
    /** Names of the models by object ID, as of the last refresh */
    __privateAdd(this, _models, /* @__PURE__ */ new Map());
    /** Refreshes run one after another, so that two of them do not create and delete the same objects */
    __privateAdd(this, _refreshQueue, Promise.resolve());
    /** The model being downloaded. Only one download runs at a time, as there is one progress state */
    __privateAdd(this, _pulling, null);
    /** Limits the requests to the model (chat, generate) to `parallel` at a time */
    __privateAdd(this, _queue, null);
    /** Answers of `chatStart`, until they are fetched with `chatResult` */
    __privateAdd(this, _pendingChats, null);
    /** Value of `info.status` */
    __privateAdd(this, _status, "starting");
    /** Version of Ollama, as of the last connection */
    __privateAdd(this, _version, "");
    /** Number of running requests started via `chat.prompt` */
    __privateAdd(this, _stateChats, 0);
    /** Time of the last use of the models by object ID, as in the states `models.<id>.lastUsed` */
    __privateAdd(this, _lastUsed, /* @__PURE__ */ new Map());
    /** Time of the last search for unused models */
    __privateAdd(this, _lastCleanup, 0);
    /** The default model was unloaded on purpose: it is not loaded again until it is loaded or used otherwise */
    __privateAdd(this, _keepLoadedPaused, false);
    /** After a failed attempt to keep the default model loaded, the next one waits until this time */
    __privateAdd(this, _keepLoadedRetryAt, 0);
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("message", this.onMessage.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  /**
   * Is called when databases are connected and adapter received configuration.
   * The container itself is started by plugin-docker (see docker-compose.yaml), not by the adapter.
   * The plugin is initialized before this method is called, so a missing image is already pulled.
   */
  async onReady() {
    try {
      await utils.I18n.init((0, import_node_path.join)(__dirname, "..", "admin"), this);
    } catch (error) {
      this.log.warn(`Cannot read the translations: ${errorText(error)}`);
    }
    new import_device_management.ModelManagement(this, __privateMethod(this, _AiServer_instances, modelBackend_fn).call(this));
    await this.setState("info.connection", false, true);
    await __privateMethod(this, _AiServer_instances, setStatus_fn).call(this, "starting");
    __privateSet(this, _queue, new import_queue.RequestQueue({
      parallel: this.config.parallel,
      maxQueue: this.config.maxQueue,
      onChange: (running) => __privateMethod(this, _AiServer_instances, onQueueChange_fn).call(this, running)
    }));
    __privateSet(this, _pendingChats, new import_pending_results.PendingResults({
      keepMs: KEEP_RESULT_MS,
      timers: {
        setTimeout: (callback, ms) => this.setTimeout(callback, ms),
        clearTimeout: (handle) => this.clearTimeout(handle)
      }
    }));
    const baseUrl = __privateMethod(this, _AiServer_instances, getBaseUrl_fn).call(this);
    if (!baseUrl) {
      await __privateMethod(this, _AiServer_instances, setError_fn).call(this, `Invalid URL of the external Ollama server: "${this.config.externalUrl}". Expected e.g. http://192.168.1.50:11434`);
      return;
    }
    if (this.config.backend === "docker") {
      if (this.config.bind === "0.0.0.0") {
        this.log.warn(
          `Ollama is reachable on port ${this.config.port} from the whole network. Ollama has no authentication: everyone in the network can use and change it.`
        );
      }
      const dockerError = await __privateMethod(this, _AiServer_instances, checkDocker_fn).call(this);
      if (dockerError) {
        await __privateMethod(this, _AiServer_instances, setError_fn).call(this, dockerError);
        return;
      }
      void (0, import_usedResources.registerUsedResource)(this, "tcpPort", {
        port: Number(this.config.port) || 11434,
        bind: this.config.bind || "127.0.0.1"
      });
    }
    __privateSet(this, _client, new import_ollama_client.OllamaClient({
      baseUrl,
      timeoutMs: __privateMethod(this, _AiServer_instances, requestTimeoutMs_fn).call(this),
      timers: {
        setTimeout: (callback, ms) => this.setTimeout(callback, ms),
        clearTimeout: (handle) => this.clearTimeout(handle)
      }
    }));
    this.log.info(`Waiting for Ollama at ${baseUrl}`);
    __privateMethod(this, _AiServer_instances, waitForOllama_fn).call(this);
  }
  /**
   * Is called when adapter shuts down - callback has to be called under any circumstances!
   *
   * @param callback - Callback function
   */
  async onUnload(callback) {
    var _a, _b, _c;
    try {
      __privateSet(this, _unloading, true);
      (_a = __privateGet(this, _queue)) == null ? void 0 : _a.clear(new Error("The adapter is stopping"));
      (_b = __privateGet(this, _client)) == null ? void 0 : _b.abortAll();
      (_c = __privateGet(this, _pendingChats)) == null ? void 0 : _c.clear();
      __privateMethod(this, _AiServer_instances, stopMonitor_fn).call(this);
      this.clearTimeout(__privateGet(this, _retryTimer));
      await this.setState("info.connection", false, true);
      await __privateMethod(this, _AiServer_instances, setStatus_fn).call(this, "stopped");
    } catch (error) {
      this.log.error(`Error during unloading: ${errorText(error)}`);
    } finally {
      callback();
    }
  }
  /**
   * Commands written into the states: `control.pull`, `control.refresh` and the buttons of the models
   *
   * @param id full state ID
   * @param state the new state, only commands (`ack: false`) are handled
   */
  async onStateChange(id, state) {
    if (!state || state.ack) {
      return;
    }
    const localId = id.substring(this.namespace.length + 1);
    try {
      if (localId === "control.pull") {
        const model = typeof state.val === "string" ? state.val.trim() : "";
        if (model) {
          void __privateMethod(this, _AiServer_instances, startPull_fn).call(this, model);
        } else {
          await this.setState(localId, "", true);
        }
      } else if (localId === "control.refresh") {
        await this.setState(localId, state.val, true);
        await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
      } else if (localId === "chat.model" || localId === "chat.system" || localId === "chat.think") {
        await this.setState(localId, state.val, true);
      } else if (localId === "chat.prompt") {
        const prompt = typeof state.val === "string" ? state.val : "";
        await this.setState(localId, prompt, true);
        if (prompt.trim()) {
          await __privateMethod(this, _AiServer_instances, chatFromStates_fn).call(this, prompt);
        }
      } else {
        const command = (0, import_objects.parseModelCommand)(localId);
        if (!command || !state.val) {
          return;
        }
        await this.setState(localId, state.val, true);
        const model = __privateGet(this, _models).get(command.id);
        if (!model) {
          throw new Error("Ollama does not have this model any more");
        }
        await __privateMethod(this, _AiServer_instances, setLoaded_fn).call(this, model, command.command === "load");
      }
    } catch (error) {
      await __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `${localId}: ${errorText(error)}`);
    }
  }
  /**
   * The sendTo API. Every message with a callback is answered, with `{ result }` or `{ error }`
   *
   * @param obj the message
   */
  async onMessage(obj) {
    if (!(obj == null ? void 0 : obj.command) || obj.command.startsWith("dm:")) {
      return;
    }
    let answer;
    if (obj.command === "getModelOptions") {
      answer = (0, import_models.modelOptions)(await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this).catch(() => []));
    } else if (obj.command === "getEndpointInfo") {
      answer = __privateMethod(this, _AiServer_instances, endpointInfo_fn).call(this, obj.message);
    } else {
      try {
        answer = { result: await __privateMethod(this, _AiServer_instances, handleCommand_fn).call(this, obj.command, obj.message) };
      } catch (error) {
        answer = { error: errorText(error) };
      }
    }
    if (obj.callback) {
      this.sendTo(obj.from, obj.command, answer, obj.callback);
    }
  }
}
_client = new WeakMap();
_connected = new WeakMap();
_unloading = new WeakMap();
_retryTimer = new WeakMap();
_monitorTimer = new WeakMap();
_monitorRunning = new WeakMap();
_subscribed = new WeakMap();
_models = new WeakMap();
_refreshQueue = new WeakMap();
_pulling = new WeakMap();
_queue = new WeakMap();
_pendingChats = new WeakMap();
_status = new WeakMap();
_version = new WeakMap();
_stateChats = new WeakMap();
_lastUsed = new WeakMap();
_lastCleanup = new WeakMap();
_keepLoadedPaused = new WeakMap();
_keepLoadedRetryAt = new WeakMap();
_AiServer_instances = new WeakSet();
handleCommand_fn = async function(command, message) {
  var _a, _b, _c, _d;
  switch (command) {
    case "listModels":
      return __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
    case "pull":
      void __privateMethod(this, _AiServer_instances, startPull_fn).call(this, getModel(message));
      return { started: true };
    case "deleteModel":
      await __privateMethod(this, _AiServer_instances, deleteModel_fn).call(this, getModel(message));
      return { deleted: true };
    case "loadModel":
      await __privateMethod(this, _AiServer_instances, setLoaded_fn).call(this, getModel(message), true);
      return { loaded: true };
    case "unloadModel":
      await __privateMethod(this, _AiServer_instances, setLoaded_fn).call(this, getModel(message), false);
      return { unloaded: true };
    case "chat":
      return __privateMethod(this, _AiServer_instances, chatAnswer_fn).call(this, message);
    case "chatStart": {
      if (!__privateGet(this, _pendingChats)) {
        throw new Error("The adapter is not ready yet");
      }
      return { id: __privateGet(this, _pendingChats).start(__privateMethod(this, _AiServer_instances, chatAnswer_fn).call(this, message)) };
    }
    case "chatResult": {
      const { id, wait } = message || {};
      if (typeof id !== "string" || !__privateGet(this, _pendingChats)) {
        throw new Error('The message has to contain the "id" returned by chatStart');
      }
      const waitMs = typeof wait === "number" && wait >= 0 ? Math.min(wait, MAX_RESULT_WAIT_MS) : 0;
      const answer = await __privateGet(this, _pendingChats).wait(id, waitMs);
      return answer.done ? { done: true, ...answer.result } : { done: false };
    }
    case "generate": {
      const { response, metrics } = await __privateMethod(this, _AiServer_instances, generate_fn).call(this, message);
      return {
        response: response.response,
        ...response.thinking ? { thinking: response.thinking } : {},
        model: response.model,
        durationMs: metrics.durationMs,
        promptTokens: metrics.promptTokens,
        completionTokens: metrics.completionTokens,
        tokensPerSecond: metrics.tokensPerSecond
      };
    }
    case "status":
      return {
        connected: __privateGet(this, _connected),
        status: __privateGet(this, _status),
        version: __privateGet(this, _version),
        baseUrl: (_b = (_a = __privateGet(this, _client)) == null ? void 0 : _a.baseUrl) != null ? _b : __privateMethod(this, _AiServer_instances, getBaseUrl_fn).call(this),
        loadedModels: await __privateMethod(this, _AiServer_instances, loadedModels_fn).call(this)
      };
    case "getEndpoint": {
      const baseUrl = (_d = (_c = __privateGet(this, _client)) == null ? void 0 : _c.baseUrl) != null ? _d : __privateMethod(this, _AiServer_instances, getBaseUrl_fn).call(this);
      if (!baseUrl) {
        throw new Error("The URL of the external Ollama server is invalid");
      }
      return { ollama: baseUrl, openai: `${baseUrl}/v1` };
    }
    default:
      throw new Error(`Unknown command "${command}"`);
  }
};
/** Timeout of a request to the model in ms */
requestTimeoutMs_fn = function() {
  return (Number(this.config.requestTimeout) || 300) * 1e3;
};
/** What the device manager of the admin needs from the adapter */
modelBackend_fn = function() {
  return {
    listModels: () => __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this),
    getChannelId: (name) => {
      const id = __privateMethod(this, _AiServer_instances, findModelId_fn).call(this, name);
      return id ? `${this.namespace}.models.${id}` : void 0;
    },
    getLastUsed: (name) => {
      const id = __privateMethod(this, _AiServer_instances, findModelId_fn).call(this, name);
      return id ? __privateGet(this, _lastUsed).get(id) : void 0;
    },
    getSettings: () => ({
      defaultModel: this.config.defaultModel || "",
      deleteUnusedDays: Number(this.config.deleteUnusedDays) || 0,
      requestTimeoutMs: __privateMethod(this, _AiServer_instances, requestTimeoutMs_fn).call(this)
    }),
    setLoaded: (name, load) => __privateMethod(this, _AiServer_instances, setLoaded_fn).call(this, name, load),
    deleteModel: (name) => __privateMethod(this, _AiServer_instances, deleteModel_fn).call(this, name),
    pull: async (name, onProgress) => {
      await __privateMethod(this, _AiServer_instances, startPull_fn).call(this, name, onProgress);
    }
  };
};
/** The URL of the Ollama API without trailing slash, or null if the configured URL is invalid */
getBaseUrl_fn = function() {
  if (this.config.backend === "external") {
    const url = (this.config.externalUrl || "").trim().replace(/\/+$/, "");
    try {
      const parsed = new URL(url);
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
    } catch {
      return null;
    }
  }
  const host = this.config.bind && this.config.bind !== "0.0.0.0" ? this.config.bind : "127.0.0.1";
  return `http://${host}:${Number(this.config.port) || 11434}`;
};
/**
 * The addresses of Ollama for the instance settings, as HTML
 *
 * @param message backend, bind address, port and URL of the external server as in the form, maybe not saved yet
 */
endpointInfo_fn = function(message) {
  const settings = message && typeof message === "object" ? message : this.config;
  const endpoints = (0, import_endpoint.getEndpoints)(settings, (0, import_endpoint.hostAddresses)((0, import_node_os.networkInterfaces)()));
  const t = (key, ...args) => (0, import_endpoint.escapeHtml)(utils.I18n.translate(key, ...args));
  if (!endpoints) {
    return { text: t("endpoint_invalid"), icon: "no-connection" };
  }
  const link = (url) => endpoints.localOnly ? `<code>${(0, import_endpoint.escapeHtml)(url)}</code>` : (
    // the default blue of a link can hardly be read on the dark theme
    `<a href="${(0, import_endpoint.escapeHtml)(url)}" target="_blank" rel="noopener noreferrer" style="color: inherit">${(0, import_endpoint.escapeHtml)(url)}</a>`
  );
  const lines = [
    `<b>${t("Ollama API")}:</b> ${endpoints.urls.map(link).join(", ")}`,
    `<b>${t("OpenAI-compatible API")}:</b> ${endpoints.urls.map((url) => `<code>${(0, import_endpoint.escapeHtml)(url)}/v1</code>`).join(", ")}`,
    t("endpoint_noKey")
  ];
  if (endpoints.localOnly) {
    lines.push(t("endpoint_localOnly", this.host || ""));
    if (settings.backend !== "external") {
      lines.push(t("endpoint_bindHint"));
    }
  }
  return { text: lines.join("<br>"), icon: "connection" };
};
checkDocker_fn = async function() {
  var _a;
  if (!this.config.dockerCpu && !this.config.dockerRocm) {
    return 'Backend "docker" is selected, but no Docker service is enabled. Please open the instance settings and save them again.';
  }
  const plugin = this.getPluginInstance("docker");
  const manager = (_a = plugin == null ? void 0 : plugin.getDockerManager) == null ? void 0 : _a.call(plugin);
  if (!manager) {
    return 'The Docker plugin is not active, so the Ollama container cannot be started. Select the backend "External Ollama server" in the instance settings to use an existing server.';
  }
  const info = await manager.getDockerDaemonInfo().catch(() => null);
  if (!(info == null ? void 0 : info.daemonRunning)) {
    return 'Docker is not available on this host. Install Docker Engine 20.10 or newer and add the user "iobroker" to the group "docker", or select the backend "External Ollama server" in the instance settings.';
  }
  this.log.debug(`Docker ${info.version || ""} is available`);
  return null;
};
/**
 * Ask /api/version until Ollama answers. On the first start the container may need a while
 * until it listens, and an external server may be down. There is no upper limit.
 */
waitForOllama_fn = function() {
  const started = Date.now();
  let delay = RETRY_MIN_MS;
  let infoLogged = false;
  const attempt = async () => {
    __privateSet(this, _retryTimer, void 0);
    if (__privateGet(this, _unloading) || !__privateGet(this, _client)) {
      return;
    }
    let version;
    try {
      version = await __privateGet(this, _client).getVersion(PROBE_TIMEOUT_MS);
    } catch (error) {
      if (__privateGet(this, _unloading)) {
        return;
      }
      if (!infoLogged && Date.now() - started >= WAIT_INFO_AFTER_MS) {
        infoLogged = true;
        this.log.info(
          this.config.backend === "docker" ? `Ollama does not answer yet (${errorText(error)}). The container may still be starting, the adapter keeps trying.` : `The external Ollama server does not answer yet (${errorText(error)}). The adapter keeps trying.`
        );
      } else {
        this.log.debug(`Ollama does not answer yet: ${errorText(error)}`);
      }
      __privateSet(this, _retryTimer, this.setTimeout(() => void attempt(), delay));
      delay = Math.min(delay * 2, RETRY_MAX_MS);
      return;
    }
    await __privateMethod(this, _AiServer_instances, onConnected_fn).call(this, version);
  };
  void attempt();
};
onConnected_fn = async function(version) {
  var _a, _b;
  __privateSet(this, _connected, true);
  __privateSet(this, _version, version);
  await this.setState("info.backendVersion", version, true);
  await this.setState("info.connection", true, true);
  await __privateMethod(this, _AiServer_instances, setStatus_fn).call(this, ((_a = __privateGet(this, _queue)) == null ? void 0 : _a.running) ? "busy" : "ready");
  this.log.info(`Connected to Ollama ${version} at ${(_b = __privateGet(this, _client)) == null ? void 0 : _b.baseUrl}`);
  let models = null;
  try {
    models = await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
  } catch (error) {
    await __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot read the models: ${errorText(error)}`);
  }
  if (!__privateGet(this, _subscribed)) {
    __privateSet(this, _subscribed, true);
    await this.subscribeStatesAsync("control.pull");
    await this.subscribeStatesAsync("control.refresh");
    await this.subscribeStatesAsync("models.*.load");
    await this.subscribeStatesAsync("models.*.unload");
    await this.subscribeStatesAsync("chat.model");
    await this.subscribeStatesAsync("chat.system");
    await this.subscribeStatesAsync("chat.think");
    await this.subscribeStatesAsync("chat.prompt");
  }
  __privateSet(this, _monitorTimer, this.setInterval(() => void __privateMethod(this, _AiServer_instances, monitor_fn).call(this), MONITOR_INTERVAL_MS));
  __privateSet(this, _lastCleanup, Date.now());
  if (models) {
    __privateMethod(this, _AiServer_instances, ensureDefaultModel_fn).call(this, models);
  }
  if (__privateMethod(this, _AiServer_instances, keptModel_fn).call(this)) {
    void __privateMethod(this, _AiServer_instances, monitor_fn).call(this);
  }
};
monitor_fn = async function() {
  if (__privateGet(this, _monitorRunning) || !__privateGet(this, _client) || !__privateGet(this, _connected)) {
    return;
  }
  __privateSet(this, _monitorRunning, true);
  try {
    let running;
    try {
      running = await __privateGet(this, _client).listRunningModels(PROBE_TIMEOUT_MS);
    } catch (error) {
      if (!__privateGet(this, _unloading)) {
        await __privateMethod(this, _AiServer_instances, onDisconnected_fn).call(this, error);
      }
      return;
    }
    await __privateMethod(this, _AiServer_instances, updateLoaded_fn).call(this, running);
    await __privateMethod(this, _AiServer_instances, keepDefaultLoaded_fn).call(this, running);
    await __privateMethod(this, _AiServer_instances, deleteUnusedModels_fn).call(this, running);
  } catch (error) {
    this.log.warn(`Cannot update the models: ${errorText(error)}`);
  } finally {
    __privateSet(this, _monitorRunning, false);
  }
};
onDisconnected_fn = async function(error) {
  __privateMethod(this, _AiServer_instances, stopMonitor_fn).call(this);
  __privateSet(this, _connected, false);
  await this.setState("info.connection", false, true);
  await __privateMethod(this, _AiServer_instances, setError_fn).call(this, `Connection to Ollama lost: ${errorText(error)}`, "warn");
  __privateMethod(this, _AiServer_instances, waitForOllama_fn).call(this);
};
stopMonitor_fn = function() {
  if (__privateGet(this, _monitorTimer)) {
    this.clearInterval(__privateGet(this, _monitorTimer));
    __privateSet(this, _monitorTimer, void 0);
  }
};
/** The client, if Ollama is reachable. Commands fail with a clear message otherwise */
requireClient_fn = function() {
  if (!__privateGet(this, _client)) {
    throw new Error("Ollama is not available, see info.lastError");
  }
  if (!__privateGet(this, _connected)) {
    throw new Error(`Ollama does not answer at ${__privateGet(this, _client).baseUrl}`);
  }
  return __privateGet(this, _client);
};
/** Read the models from Ollama and bring the objects below `models` up to date */
refreshModels_fn = function() {
  const run = __privateGet(this, _refreshQueue).then(() => __privateMethod(this, _AiServer_instances, syncModels_fn).call(this));
  __privateSet(this, _refreshQueue, run.catch(() => void 0));
  return run;
};
syncModels_fn = async function() {
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  const [models, running] = await Promise.all([client.listModels(), client.listRunningModels()]);
  const infos = (0, import_models.toModelInfos)(models, running);
  const current = /* @__PURE__ */ new Map();
  const now = Date.now();
  for (const info of infos) {
    const id = (0, import_objects.toModelId)(info.name, this.FORBIDDEN_CHARS);
    const other = current.get(id);
    if (other) {
      this.log.warn(
        `The models ${other} and ${info.name} get the same object ID "${id}", only ${other} is shown`
      );
      continue;
    }
    current.set(id, info.name);
    if (__privateGet(this, _models).get(id) !== info.name) {
      await this.extendObject(`models.${id}`, { type: "channel", common: { name: info.name }, native: {} });
      for (const [key, common] of Object.entries(import_objects.MODEL_STATES)) {
        await this.extendObject(`models.${id}.${key}`, { type: "state", common, native: {} });
      }
    }
    for (const [key, value] of Object.entries(info)) {
      await this.setStateChangedAsync(`models.${id}.${key}`, value, true);
    }
    if (!__privateGet(this, _lastUsed).has(id)) {
      const state = await this.getStateAsync(`models.${id}.lastUsed`);
      const known = typeof (state == null ? void 0 : state.val) === "number" && state.val > 0 ? state.val : 0;
      __privateGet(this, _lastUsed).set(id, known || now);
      if (!known) {
        await this.setState(`models.${id}.lastUsed`, now, true);
      }
    }
    if (info.loaded) {
      await __privateMethod(this, _AiServer_instances, markUsed_fn).call(this, id, now);
    }
  }
  const prefix = `${this.namespace}.models.`;
  const channels = await this.getObjectViewAsync("system", "channel", {
    startkey: prefix,
    endkey: `${prefix}\u9999`
  });
  for (const row of channels.rows) {
    const id = row.id.substring(prefix.length);
    if (!id.includes(".") && !current.has(id)) {
      this.log.debug(`Model ${id} does not exist any more, deleting its objects`);
      await this.delObjectAsync(`models.${id}`, { recursive: true });
      __privateGet(this, _lastUsed).delete(id);
    }
  }
  __privateSet(this, _models, current);
  return infos;
};
updateLoaded_fn = async function(running) {
  const known = [...__privateGet(this, _models).values()];
  if (running.some((item) => !known.some((name) => (0, import_models.sameModel)(name, item.name || item.model)))) {
    await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
    return;
  }
  for (const [id, name] of __privateGet(this, _models)) {
    const loaded = running.some((item) => (0, import_models.sameModel)(item.name || item.model, name));
    await this.setStateChangedAsync(`models.${id}.loaded`, loaded, true);
    if (loaded) {
      await __privateMethod(this, _AiServer_instances, markUsed_fn).call(this, id);
    }
  }
};
/**
 * Object ID of a downloaded model
 *
 * @param name name of the model, as given or as Ollama reports it
 */
findModelId_fn = function(name) {
  for (const [id, known] of __privateGet(this, _models)) {
    if ((0, import_models.sameModel)(known, name)) {
      return id;
    }
  }
  return void 0;
};
markUsed_fn = async function(id, now = Date.now()) {
  var _a;
  if (now - ((_a = __privateGet(this, _lastUsed).get(id)) != null ? _a : 0) < import_usage.LAST_USED_RESOLUTION_MS) {
    return;
  }
  __privateGet(this, _lastUsed).set(id, now);
  await this.setState(`models.${id}.lastUsed`, now, true);
};
/**
 * A request was answered by the model: it is in use
 *
 * @param name the model as named in the answer
 */
noteUse_fn = function(name) {
  const id = __privateMethod(this, _AiServer_instances, findModelId_fn).call(this, name);
  if (id) {
    __privateMethod(this, _AiServer_instances, markUsed_fn).call(this, id).catch((error) => this.log.debug(`Cannot write the last use: ${errorText(error)}`));
  }
};
deleteModel_fn = async function(model) {
  await __privateMethod(this, _AiServer_instances, requireClient_fn).call(this).deleteModel(model);
  this.log.info(`Model ${model} deleted`);
  await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
};
deleteUnusedModels_fn = async function(running) {
  const days = Number(this.config.deleteUnusedDays) || 0;
  const now = Date.now();
  if (days <= 0 || now - __privateGet(this, _lastCleanup) < CLEANUP_INTERVAL_MS) {
    return;
  }
  __privateSet(this, _lastCleanup, now);
  const models = [...__privateGet(this, _models)].map(([id, name]) => ({
    name,
    loaded: running.some((item) => (0, import_models.sameModel)(item.name || item.model, name)),
    lastUsed: __privateGet(this, _lastUsed).get(id)
  }));
  const unused = (0, import_usage.findUnusedModels)(models, now, days, [this.config.defaultModel || "", __privateGet(this, _pulling) || ""]);
  for (const model of unused) {
    try {
      await __privateMethod(this, _AiServer_instances, requireClient_fn).call(this).deleteModel(model);
      this.log.info(`Model ${model} deleted, because it was not used for ${days} days`);
    } catch (error) {
      await __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot delete the unused model ${model}: ${errorText(error)}`);
    }
  }
  if (unused.length) {
    await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this);
  }
};
setLoaded_fn = async function(model, load) {
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  const kept = !!__privateMethod(this, _AiServer_instances, keptModel_fn).call(this) && (0, import_models.sameModel)(model, __privateMethod(this, _AiServer_instances, keptModel_fn).call(this));
  if (load) {
    await client.loadModel(model, (0, import_keep_loaded.keepAliveFor)(model, this.config.keepAlive, __privateMethod(this, _AiServer_instances, keptModel_fn).call(this)));
  } else {
    await client.unloadModel(model);
  }
  this.log.info(`Model ${model} ${load ? "loaded" : "unloaded"}`);
  if (kept) {
    __privateSet(this, _keepLoadedPaused, !load);
    if (!load) {
      this.log.info(`The default model ${model} stays unloaded until it is loaded again or used`);
    }
  }
  await __privateMethod(this, _AiServer_instances, updateLoaded_fn).call(this, await client.listRunningModels());
};
/** The model to keep loaded: the default model if "Keep the default model loaded" is on, else empty */
keptModel_fn = function() {
  return this.config.keepDefaultLoaded ? (this.config.defaultModel || "").trim() : "";
};
keepDefaultLoaded_fn = async function(running) {
  var _a;
  const model = __privateMethod(this, _AiServer_instances, keptModel_fn).call(this);
  if (!model || !__privateMethod(this, _AiServer_instances, findModelId_fn).call(this, model)) {
    return;
  }
  if (running.some((item) => (0, import_models.sameModel)(item.name || item.model, model))) {
    __privateSet(this, _keepLoadedPaused, false);
  }
  const action = (0, import_keep_loaded.keepLoadedAction)(model, running);
  if (action === "none" || __privateGet(this, _keepLoadedPaused) || ((_a = __privateGet(this, _queue)) == null ? void 0 : _a.running) || Date.now() < __privateGet(this, _keepLoadedRetryAt)) {
    return;
  }
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  try {
    if (action === "load") {
      this.log.info(`Loading the default model ${model}, it stays loaded`);
    } else {
      this.log.debug(`The default model ${model} would be unloaded some time, loading it for good`);
    }
    await client.loadModel(model, import_keep_loaded.KEEP_FOREVER);
    if (action === "load") {
      await __privateMethod(this, _AiServer_instances, updateLoaded_fn).call(this, await client.listRunningModels());
    }
  } catch (error) {
    __privateSet(this, _keepLoadedRetryAt, Date.now() + KEEP_LOADED_RETRY_MS);
    await __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot keep the default model ${model} loaded, trying again in ${KEEP_LOADED_RETRY_MS / 6e4} minutes: ${errorText(error)}`);
  }
};
/**
 * Download the default model if Ollama does not have it, e.g. on the first start
 *
 * @param models the downloaded models
 */
ensureDefaultModel_fn = function(models) {
  const model = (this.config.defaultModel || "").trim();
  if (!model || __privateGet(this, _pulling) || models.some((item) => (0, import_models.sameModel)(item.name, model))) {
    return;
  }
  this.log.info(`The default model ${model} is not downloaded yet, downloading it now`);
  try {
    void __privateMethod(this, _AiServer_instances, startPull_fn).call(this, model);
  } catch (error) {
    void __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot download the default model: ${errorText(error)}`);
  }
};
/**
 * Start the download of a model. Its progress goes to `control.pullProgress`, the result to the log.
 * Throws at once if the download cannot start.
 *
 * @param model name of the model
 * @param onProgress gets the progress in percent (null if the message has none) and the status of Ollama
 * @returns the download, which fails if the download fails. The error is reported anyway, so there is no need to wait.
 */
startPull_fn = function(model, onProgress) {
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  if (!(0, import_ollama_client.isValidModelName)(model)) {
    throw new Error(`Invalid model name: ${JSON.stringify(model)}`);
  }
  if (__privateGet(this, _pulling)) {
    throw new Error(`The download of ${__privateGet(this, _pulling)} is still running`);
  }
  __privateSet(this, _pulling, model);
  const download = __privateMethod(this, _AiServer_instances, pull_fn).call(this, client, model, onProgress);
  void download.catch(() => void 0);
  return download;
};
pull_fn = async function(client, model, onProgress) {
  let lastWrite = 0;
  let lastPercent = 0;
  const writeProgress = (percent) => {
    this.setState("control.pullProgress", percent, true).catch(
      (error) => this.log.debug(`Cannot write the progress: ${errorText(error)}`)
    );
  };
  try {
    await this.setState("control.pull", model, true);
    await this.setState("control.pullProgress", 0, true);
    this.log.info(`Downloading model ${model}`);
    await client.pull(model, (status, percent) => {
      var _a;
      onProgress == null ? void 0 : onProgress(percent, (_a = status.status) != null ? _a : "");
      const now = Date.now();
      if (percent === null || percent === lastPercent || now - lastWrite < PULL_PROGRESS_INTERVAL_MS) {
        return;
      }
      lastWrite = now;
      lastPercent = percent;
      writeProgress(percent);
    });
    await this.setState("control.pullProgress", 100, true);
    this.log.info(`Model ${model} downloaded`);
  } catch (error) {
    if (!__privateGet(this, _unloading)) {
      await this.setState("control.pullProgress", 0, true);
      await __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot download model ${model}: ${errorText(error)}`);
    }
    throw error;
  } finally {
    __privateSet(this, _pulling, null);
  }
  await __privateMethod(this, _AiServer_instances, refreshModels_fn).call(this).catch((error) => __privateMethod(this, _AiServer_instances, reportError_fn).call(this, `Cannot read the models: ${errorText(error)}`));
};
/** Default model and keep-alive for the requests */
requestDefaults_fn = function() {
  return { model: this.config.defaultModel, keepAlive: this.config.keepAlive, keptModel: __privateMethod(this, _AiServer_instances, keptModel_fn).call(this) };
};
chat_fn = async function(message) {
  var _a, _b;
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  const request = (0, import_requests.toChatRequest)(message, __privateMethod(this, _AiServer_instances, requestDefaults_fn).call(this));
  this.log.debug(`Chat with ${request.model}: ${(0, import_requests.shorten)(request.messages[request.messages.length - 1].content)}`);
  const result = await __privateMethod(this, _AiServer_instances, runRequest_fn).call(this, () => client.chat(request));
  __privateMethod(this, _AiServer_instances, noteUse_fn).call(this, result.response.model || request.model);
  this.log.debug(
    `Answer of ${result.response.model} after ${result.metrics.durationMs} ms: ${(0, import_requests.shorten)((_b = (_a = result.response.message) == null ? void 0 : _a.content) != null ? _b : "")}`
  );
  return result;
};
chatAnswer_fn = async function(message) {
  const { response, metrics } = await __privateMethod(this, _AiServer_instances, chat_fn).call(this, message);
  return {
    message: response.message,
    model: response.model,
    durationMs: metrics.durationMs,
    promptTokens: metrics.promptTokens,
    completionTokens: metrics.completionTokens,
    tokensPerSecond: metrics.tokensPerSecond
  };
};
generate_fn = async function(message) {
  var _a, _b;
  const client = __privateMethod(this, _AiServer_instances, requireClient_fn).call(this);
  const request = (0, import_requests.toGenerateRequest)(message, __privateMethod(this, _AiServer_instances, requestDefaults_fn).call(this));
  this.log.debug(`Generate with ${request.model}: ${(0, import_requests.shorten)((_a = request.prompt) != null ? _a : "")}`);
  const result = await __privateMethod(this, _AiServer_instances, runRequest_fn).call(this, () => client.generate(request));
  __privateMethod(this, _AiServer_instances, noteUse_fn).call(this, result.response.model || request.model);
  this.log.debug(
    `Answer of ${result.response.model} after ${result.metrics.durationMs} ms: ${(0, import_requests.shorten)((_b = result.response.response) != null ? _b : "")}`
  );
  return result;
};
runRequest_fn = async function(request) {
  if (!__privateGet(this, _queue)) {
    throw new Error("The adapter is not ready yet");
  }
  const { response, durationMs } = await __privateGet(this, _queue).run(async () => {
    const started = Date.now();
    const response2 = await request();
    return { response: response2, durationMs: Date.now() - started };
  });
  const metrics = (0, import_requests.toMetrics)(response, durationMs);
  await this.setState("metrics.lastDuration", metrics.durationMs, true);
  await this.setState("metrics.tokensPerSecond", metrics.tokensPerSecond, true);
  await this.setState("metrics.promptTokens", metrics.promptTokens, true);
  await this.setState("metrics.completionTokens", metrics.completionTokens, true);
  return { response, metrics };
};
chatFromStates_fn = async function(prompt) {
  var _a, _b;
  const model = await this.getStateAsync("chat.model");
  const system = await this.getStateAsync("chat.system");
  const think = await this.getStateAsync("chat.think");
  __privateWrapper(this, _stateChats)._++;
  await this.setState("chat.running", true, true);
  try {
    const { response } = await __privateMethod(this, _AiServer_instances, chat_fn).call(this, {
      model: typeof (model == null ? void 0 : model.val) === "string" ? model.val : "",
      system: typeof (system == null ? void 0 : system.val) === "string" && system.val.trim() ? system.val : void 0,
      messages: [{ role: "user", content: prompt }],
      think: !!(think == null ? void 0 : think.val)
    });
    await this.setState("chat.response", (_b = (_a = response.message) == null ? void 0 : _a.content) != null ? _b : "", true);
  } finally {
    __privateWrapper(this, _stateChats)._--;
    if (!__privateGet(this, _stateChats) && !__privateGet(this, _unloading)) {
      await this.setState("chat.running", false, true);
    }
  }
};
/**
 * `info.status` is `busy` while requests to the model run
 *
 * @param running number of running requests
 */
onQueueChange_fn = function(running) {
  if (!__privateGet(this, _connected) || __privateGet(this, _unloading)) {
    return;
  }
  const status = running ? "busy" : "ready";
  if (status !== __privateGet(this, _status)) {
    __privateMethod(this, _AiServer_instances, setStatus_fn).call(this, status).catch((error) => this.log.debug(`Cannot write the status: ${errorText(error)}`));
  }
};
loadedModels_fn = async function() {
  if (!__privateGet(this, _client) || !__privateGet(this, _connected)) {
    return [];
  }
  try {
    const running = await __privateGet(this, _client).listRunningModels(PROBE_TIMEOUT_MS);
    return running.map((item) => item.name || item.model);
  } catch {
    return [];
  }
};
setStatus_fn = async function(status) {
  __privateSet(this, _status, status);
  await this.setState("info.status", status, true);
};
setError_fn = async function(message, level = "error") {
  this.log[level](message);
  await this.setState("info.lastError", message, true);
  await __privateMethod(this, _AiServer_instances, setStatus_fn).call(this, "error");
};
reportError_fn = async function(message) {
  this.log.error(message);
  await this.setState("info.lastError", message, true);
};
if (require.main !== module) {
  module.exports = (options) => new AiServer(options);
} else {
  (() => new AiServer())();
}
//# sourceMappingURL=main.js.map
