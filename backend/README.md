# BLocate backend

A Node.js service that receives patient readings over MQTT, classifies them, alerts guardians, and records the results in GunDB and on an Ethereum contract. It has no REST API.

For what the project does and what is still missing, see the [main README](../README.md).

## Run it

You need Node.js 18 or newer and [Mosquitto](https://mosquitto.org/download/). On-chain features also need a wallet with Sepolia test ETH.

```bash
npm install
cp .env.example .env   # then edit .env, see below
mosquitto -v           # in another terminal, before starting the backend
npm start
```

Mosquitto 2 only accepts local connections by default. To connect an ESP32 on your network, add a listener to the Mosquitto configuration.

## Configuration

Settings are read from `.env`. The `TON_` names are misleading: the code talks to an Ethereum-compatible network, and `.env.example` uses Sepolia.

| Variable | Purpose |
| --- | --- |
| `MQTT_BROKER`, `MQTT_USERNAME`, `MQTT_PASSWORD` | Broker connection |
| `TON_RPC` | Ethereum RPC URL, for example from Alchemy |
| `TON_PRIVATE_KEY` | Wallet that signs on-chain events. It must be the patient or guardian wallet of a device, or the contract rejects the event |
| `TON_CONTRACT_ADDRESS` | Address of the deployed `PatientMonitor` contract |
| `SEPOLIA_RPC_URL`, `PRIVATE_KEY` | Used only by Hardhat when deploying |
| `AI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_API_URL` | Optional Gemini interpretation. Set `AI_ENABLED=false` to turn it off |
| `WEBSOCKET_ENABLED`, `WEBSOCKET_PORT` | Alert WebSocket. On by default, port 8080 |
| `TELEGRAM_ENABLED`, `TELEGRAM_BOT_TOKEN` | Optional Telegram alerts. Off by default |

Without a valid wallet key and contract address, the backend still receives and stores readings. It cannot log on-chain, check the geofence or notify guardians, because all three need the device record from the contract.

## Send test data

A single reading:

```bash
mosquitto_pub -h localhost -t "patient/test-001/telemetry" \
  -m '{"deviceId":"test-001","bpm":75,"temp":36.5,"gps":"14.5995,120.9842"}'
```

A simulated sensor that publishes every 5 seconds as `patient-001`:

```bash
cd ../scripts
npm install
node mqtt-test.js
```

## How a reading is handled

Messages arrive on `patient/<deviceId>/telemetry`. Messages on `patient/<deviceId>/alert`, meant for the emergency button, are always treated as `critical`.

| Type | Heart rate (BPM) | Temperature (°C) |
| --- | --- | --- |
| `critical` | below 40 or above 140 | below 35 or above 39 |
| `alert` | below 50 or above 120 | below 35.5 or above 38 |
| `normal` | everything else | everything else |

A normal reading taken more than 0.5 km from the registered home location becomes an `alert`. Only registered devices have a home location to check against.

The guardian is notified first. The reading is then saved to GunDB and, for `alert` and `critical`, its SHA-256 hash is written to the contract. Normal readings are not written on-chain, to save gas.

## Receiving alerts

Connect to `ws://localhost:8080/notifications` and send:

```json
{ "type": "subscribe", "guardianAddress": "0x...", "telegramChatId": "optional" }
```

There is no check that the subscriber owns the wallet address, so do not expose this port publicly. Telegram chat IDs are kept in memory and must be sent again after a restart.

## Smart contracts

| Contract | Purpose |
| --- | --- |
| `PatientMonitor` | Entry point. Deploys the other two and forwards calls to them |
| `DeviceRegistry` | Devices, patients, guardians and guardian names |
| `EventLogger` | Hashes of logged events |

Deploy to Sepolia:

```bash
npx hardhat run scripts/deploy.js --network sepolia
```

Then put the printed address in `TON_CONTRACT_ADDRESS` and in the [frontend pages](../frontend/README.md#contract-address), so both sides use the same contract. An earlier deployment is at [`0xf0916175fDF2678f46cF9997352C1A68f2133F84`](https://sepolia.etherscan.io/address/0xf0916175fDF2678f46cF9997352C1A68f2133F84), which differs from the addresses in the frontend.

### Known issues

The contracts have not been audited.

- `deactivateDevice` always reverts when called through `PatientMonitor`.
- `setGuardianName` called through `PatientMonitor` saves the name under the contract's address instead of the guardian's.
- `scripts/register-device.js` and `scripts/test-contracts.js` use an older `registerDevice` signature and fail.

## Files

```txt
index.js                 Starts and stops the service
mqttClient.js            MQTT connection
logic.js                 Handling of readings and alerts
gunClient.js             GunDB storage and relay (port 8765)
tonBlockchain.js         Contract calls
aiClient.js              Gemini requests
notificationService.js   WebSocket and Telegram alerts
config.js                Settings from .env
utils/crypto.js          Event hashing and classification thresholds
utils/geo.js             Distance between two GPS points
contracts/               Solidity sources
scripts/                 Hardhat scripts
```
