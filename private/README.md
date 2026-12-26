# OpenClaw Voice Lab

Voice Lab starts a private OpenClaw gateway with German voice input and output for every agent in that instance. It uses Silero for voice activity, Vosk for dictation, Qwen3 4B Instruct via Ollama for agent replies and Tiny Voca DE for speech. The default voice is DE-F with the warm style.

## Before you start

Unpack the Voice Lab release into a permanent directory or use a checkout. Run commands from its root. Allow several GB of disk space and an internet connection during setup. Qwen alone requires roughly 2.5 GB. The installed speech workers and local language model need no external AI credentials.

The default test agents are Main and Buchhaltung. To choose a different roster, create the following file **before first use**, keeping `main` and the launcher's initial agent `buchhaltung`. The identifiers are examples. Existing configurations are preserved on restart.

```sh
mkdir -p .local/lab/roster
printf '%s\n' '{"main":"Main","buchhaltung":"Accounting","marketing":"Marketing"}' > .local/lab/roster/agents.json
```

Each agent gets a fresh workspace with instructions to answer briefly in German. The lab does not import accounts, tools, chats, business records or prompts from another gateway. Agent names alone do not reproduce the capabilities of an existing agent.

## Native macOS

Use an Apple Silicon Mac with OpenClaw 2026.12.18, Node 24.16 or later in the 24.x line, Ollama, uv, Git, curl, shasum and the system Python 3.9 or later. uv installs Python 3.12 for speech. Native Ollama can use the Apple GPU.

```sh
./private/mac.sh open
```

The first invocation installs the plugin, starts separate services and opens a signed-in browser window. Use `start` to skip the browser. The launcher uses the installed OpenClaw CLI with a dedicated home, configuration, working directories and loopback ports. It runs in the current macOS login session. Keep the installation path stable.

| Command | Effect |
| --- | --- |
| `./private/mac.sh status` | Show the two lab jobs |
| `./private/mac.sh verify` | Check dictation and realtime availability for each agent |
| `./private/mac.sh stop` | Stop the lab gateway and its Ollama instance |
| `./private/mac.sh setup` | Refresh the installed plugin and dependencies while stopped |

## Docker Compose

Install Docker with Compose v2 or newer and Python 3 for the launcher. Use a local Docker context. Compose runs its own gateway and Ollama. On Docker Desktop for Mac, Ollama in this configuration uses the CPU. A reply can take minutes on a busy machine. Prefer native macOS for conversation.

```sh
./private/docker.sh open
```

The command builds the gateway locally, starts the services, checks the agent profiles and opens the dashboard. For the published GHCR relay, prefix the command with `COMPOSE_FILE=compose.yaml:compose.ghcr.yaml`. The bundled Node relay works without registry access to the project image. Both bind only to the loopback interface on the host.

To run the steps separately, use the following commands.

```sh
docker compose up --build -d --wait --wait-timeout 1200
python3 private/lab.py docker-verify
python3 private/lab.py docker-open
```

Check services with `docker compose ps -a`. The one-time `model-init` container exits with code 0 on success. It can copy the lab's existing model cache through a read-only mount. The gateway and inference service use an internal Docker network. The TCP relay connects the local browser to that network. Run `./private/docker.sh stop` to stop the stack and retain the named volumes.

### Upgrade from 0.1.0

Stop Compose from the existing project directory. Replace the installer files with the 0.1.1 archive in the same directory and run `./private/docker.sh open` again. The launcher rebuilds the gateway image with the corrected plugin directory permissions. Keep the existing project name, volumes and `.local` directory. No change to host permissions is needed.

## First conversation

1. Select the intended agent in the top left of the dashboard.
2. Click **Tap to talk** beside the message field. Grant microphone access. **Dictate** transcribes a message. The separate top button targets the home agent.
3. Speak a short German sentence and pause. Model loading can delay the first answer. Speaking again interrupts playback.
4. Close the session and use the stop command when finished. Closing a tab leaves the services running.

## Data and troubleshooting

| Installation | Dashboard | Ollama | Storage |
| --- | --- | --- | --- |
| Mac | 127.0.0.1 port 18884 | 127.0.0.1 port 11584 | `.local/lab/mac` and `.local/lab/ollama` |
| Compose | 127.0.0.1 port 18894 | internal port 11434 | `state` and `llm` volumes |

The two installations keep separate histories. The native gateway has no network firewall of its own. Treat logs, local history, dashboard sign-in links, volumes, local images and the `.local` directory as private. Native settings live at `.local/lab/mac/state/openclaw.json`. Check the logs under `.local/lab/mac/` if startup fails.

If authentication expires, use the launcher again. The verification command creates missing main sessions and checks each provider's readiness. It never uses the microphone. If transcription works but the reply is slow, check the selected agent and the Ollama log before changing the silence threshold. See [third-party licenses](../THIRD_PARTY.md) before sharing any locally built images.
