# BLocate

![BLocate banner: Be There, Anywhere](https://i.imgur.com/xNlL0xh.png)

BLocate watches over people with dementia and older adults. A wearable sends heart rate, body temperature and GPS position. If a reading is abnormal, or the person moves more than 500 m from home, the backend alerts their guardian.

Readings are stored in GunDB, a peer-to-peer database. For every alert, a hash of the reading is also written to an Ethereum smart contract, so the stored record can later be checked for changes.

## Project status

This is a hackathon prototype. Do not use it for real medical monitoring.

| Part | State |
| --- | --- |
| Backend: MQTT, classification, geofence, storage, on-chain logging | Implemented |
| Alerts over WebSocket and Telegram | Backend only. The dashboard does not subscribe yet |
| Wallet login, patient registration, patient list | Implemented, reads and writes the contract |
| Vitals, distance, map and history in the dashboard | Placeholder data |
| ESP32 firmware | Sends simulated readings. The sensors are not read yet |

Patient names, ages and home coordinates are stored as plain text on a public blockchain. Only register made-up patients.

## How it works

1. The wearable publishes a reading to an MQTT broker.
2. The backend classifies it as `normal`, `alert` or `critical`, and checks the distance from home.
3. For `alert` and `critical`, the backend notifies the guardian.
4. The full reading is saved to GunDB.
5. For `alert` and `critical`, a SHA-256 hash of the reading is written to the contract.

The diagrams below show the intended design. In the current code, the device connects over Wi-Fi instead of NB-IoT, IPFS is not used, and the dashboard does not read from GunDB.

![Planned hardware: an armband with an ESP32-S3, GPS, temperature and heart rate sensors, connected through NB-IoT](https://i.imgur.com/Mj2zeHv.png)

![Planned layers: devices, backend nodes, storage, blockchain and application](https://i.imgur.com/ZvZmli8.png)

User flow (labels in Indonesian):

![User flow from login to registering a device and viewing patient history](https://i.imgur.com/vAbo7eK.png)

## Run it locally

You need Node.js 20.9 or newer, [Mosquitto](https://mosquitto.org/download/), and a browser with MetaMask set to the Sepolia test network.

1. Install the dependencies from the repository root:

   ```bash
   (cd backend && npm install)
   (cd frontend && npm install)
   ```

2. Create the backend settings file, then fill it in using the [backend README](backend/README.md#configuration):

   ```bash
   cp backend/.env.example backend/.env
   ```

3. Start the MQTT broker. The backend exits if it cannot reach one.

   ```bash
   mosquitto -v
   ```

4. Start the backend in a second terminal:

   ```bash
   cd backend && npm start
   ```

5. Start the frontend in a third terminal, then open <http://localhost:3000>:

   ```bash
   cd frontend && npm run dev
   ```

6. Send a test reading. The result appears in the backend terminal, not in the dashboard.

   ```bash
   mosquitto_pub -h localhost -t "patient/test-001/telemetry" \
     -m '{"deviceId":"test-001","bpm":75,"temp":36.5,"gps":"14.5995,120.9842"}'
   ```

## Repository layout

```txt
backend/    Node.js service, smart contracts and deploy scripts
frontend/   Next.js landing page and guardian dashboard
scripts/    ESP32 firmware and a simulated sensor for testing
```

See the [backend README](backend/README.md) and the [frontend README](frontend/README.md) for details.
