/**
 * Simulated ESP32: publishes random vitals every 5 seconds
 */

import mqtt from 'mqtt';

const MQTT_BROKER = 'mqtt://localhost:1883';
const DEVICE_ID = 'patient-001';

const client = mqtt.connect(MQTT_BROKER);

function generateMockVitals() {
  // These scenarios are milder than the backend thresholds in utils/crypto.js:
  // the backend rates "alert" values as normal and "critical" values as alert
  const scenarios = [
    {
      bpm: 70 + Math.random() * 20,      // 70-90
      temp: 36.2 + Math.random() * 0.8,  // 36.2-37.0
      scenario: 'normal'
    },
    {
      bpm: 100 + Math.random() * 15,     // 100-115
      temp: 37.4 + Math.random() * 0.4,  // 37.4-37.8
      scenario: 'alert'
    },
    {
      bpm: 125 + Math.random() * 15,     // 125-140
      temp: 38.2 + Math.random() * 0.5,  // 38.2-38.7
      scenario: 'critical'
    }
  ];

  // 80% normal, 15% alert, 5% critical
  const rand = Math.random();
  let selectedScenario;
  if (rand < 0.80) {
    selectedScenario = scenarios[0];
  } else if (rand < 0.95) {
    selectedScenario = scenarios[1];
  } else {
    selectedScenario = scenarios[2];
  }

  // Random position within about 0.8 km of central Manila
  const baseLat = 14.5995;
  const baseLng = 120.9842;
  const gps = `${(baseLat + (Math.random() - 0.5) * 0.01).toFixed(6)},${(baseLng + (Math.random() - 0.5) * 0.01).toFixed(6)}`;

  return {
    deviceId: DEVICE_ID,
    bpm: Math.round(selectedScenario.bpm),
    temp: parseFloat(selectedScenario.temp.toFixed(1)),
    gps: gps,
    timestamp: Date.now(),
    scenario: selectedScenario.scenario
  };
}

client.on('connect', () => {
  console.log('Connected to MQTT broker:', MQTT_BROKER);
  console.log('Publishing mock sensor data...\n');
  
  sendTelemetry();
  
  setInterval(sendTelemetry, 5000);
  
  // One emergency alert after 15 seconds
  setTimeout(sendAlert, 15000);
});

client.on('error', (error) => {
  console.error('MQTT connection error:', error.message);
  process.exit(1);
});

client.on('close', () => {
  console.log('Connection closed');
});

function sendTelemetry() {
  const data = generateMockVitals();
  const topic = `patient/${DEVICE_ID}/telemetry`;
  
  console.log(`[${new Date().toLocaleTimeString()}] Sending telemetry:`);
  console.log(`   Topic: ${topic}`);
  console.log(`   BPM: ${data.bpm} | Temp: ${data.temp}°C | GPS: ${data.gps}`);
  console.log(`   Scenario: ${data.scenario.toUpperCase()}`);
  
  client.publish(topic, JSON.stringify(data), (err) => {
    if (err) {
      console.error('   Publish failed:', err.message);
    } else {
      console.log('   Published successfully\n');
    }
  });
}

function sendAlert() {
  const alertData = {
    deviceId: DEVICE_ID,
    type: 'manual',
    message: 'Patient pressed emergency button!',
    bpm: 145,
    temp: 38.9,
    gps: '14.5995,120.9842',
    timestamp: Date.now()
  };
  
  const topic = `patient/${DEVICE_ID}/alert`;
  
  console.log(`[${new Date().toLocaleTimeString()}] Sending ALERT:`);
  console.log(`   Topic: ${topic}`);
  console.log(`   Type: ${alertData.type}`);
  console.log(`   Message: ${alertData.message}`);
  
  client.publish(topic, JSON.stringify(alertData), (err) => {
    if (err) {
      console.error('   Alert publish failed:', err.message);
    } else {
      console.log('   Alert sent successfully\n');
    }
  });
}

process.on('SIGINT', () => {
  console.log('\n\nStopping mock sensor...');
  client.end();
  process.exit(0);
});

console.log('Mock IoT Sensor Started');
console.log('================================');
console.log(`Device ID: ${DEVICE_ID}`);
console.log(`MQTT Broker: ${MQTT_BROKER}`);
console.log('================================\n');
