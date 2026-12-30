/**
 * ESP32 patient monitor: publishes readings over MQTT.
 * Readings are simulated for now, see readSensors().
 * 
 * Planned hardware:
 * - ESP32 board
 * - MAX30102 (Heart rate & SpO2 sensor)
 * - MLX90614 or DS18B20 (Temperature sensor)
 * - GPS module (NEO-6M or similar)
 * 
 * Libraries:
 * - PubSubClient (MQTT)
 * - WiFi
 * - ArduinoJson
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// WiFi credentials. Do not commit real ones
const char* ssid = "Mesh18";
const char* password = "18181818";

// MQTT broker
const char* mqtt_server = "10.160.83.208";  // IP of the computer running the broker
const int mqtt_port = 1883;
const char* device_id = "patient-001";

char telemetry_topic[50];
char alert_topic[50];

WiFiClient espClient;
PubSubClient client(espClient);

// Latest readings
float currentBPM = 75.0;
float currentTemp = 36.5;
String currentGPS = "14.5995,120.9842";

unsigned long lastPublish = 0;
const long publishInterval = 600000;  // 10 minutes

void setup() {
  Serial.begin(115200);
  delay(1000);
  
  Serial.println("\n========================================");
  Serial.println("Patient Guardian - ESP32 IoT Node");
  Serial.println("========================================");
  
  sprintf(telemetry_topic, "patient/%s/telemetry", device_id);
  sprintf(alert_topic, "patient/%s/alert", device_id);
  
  setupWiFi();
  
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  
  Serial.println("Setup complete!");
  Serial.println("========================================\n");
}

void loop() {
  if (!client.connected()) {
    reconnectMQTT();
  }
  client.loop();
  
  unsigned long currentMillis = millis();
  if (currentMillis - lastPublish >= publishInterval) {
    lastPublish = currentMillis;
    
    readSensors();
    
    publishTelemetry();
  }
}

void setupWiFi() {
  Serial.print("Connecting to WiFi: ");
  Serial.println(ssid);
  
  WiFi.begin(ssid, password);
  
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  
  Serial.println("\nWiFi connected!");
  Serial.print("IP address: ");
  Serial.println(WiFi.localIP());
}

void reconnectMQTT() {
  while (!client.connected()) {
    Serial.print("Connecting to MQTT broker...");
    
    if (client.connect(device_id)) {
      Serial.println(" Connected!");
    } else {
      Serial.print(" Failed, rc=");
      Serial.print(client.state());
      Serial.println(" Retrying in 5 seconds...");
      delay(5000);
    }
  }
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.print("Message received on topic: ");
  Serial.println(topic);
}

void readSensors() {
  // TODO: read the real sensors instead of generating values
  // 60 to 79 BPM
  currentBPM = 70.0 + random(-10, 10);
  
  // 36.0 to 36.9 °C
  currentTemp = 36.5 + (random(-5, 5) / 10.0);
  
  // Up to about 0.8 km from central Manila, so it can trigger the geofence
  float lat = 14.5995 + (random(-50, 50) / 10000.0);
  float lng = 120.9842 + (random(-50, 50) / 10000.0);
  currentGPS = String(lat, 6) + "," + String(lng, 6);
  
  Serial.println("\nSensor Readings:");
  Serial.printf("   BPM: %.1f\n", currentBPM);
  Serial.printf("   Temp: %.1f°C\n", currentTemp);
  Serial.printf("   GPS: %s\n", currentGPS.c_str());
}

void publishTelemetry() {
  StaticJsonDocument<256> doc;
  
  doc["deviceId"] = device_id;
  doc["bpm"] = (int)currentBPM;
  doc["temp"] = currentTemp;
  doc["gps"] = currentGPS;
  doc["timestamp"] = millis();
  
  char jsonBuffer[256];
  serializeJson(doc, jsonBuffer);
  
  Serial.println("\nPublishing telemetry...");
  Serial.printf("   Topic: %s\n", telemetry_topic);
  Serial.printf("   Payload: %s\n", jsonBuffer);
  
  if (client.publish(telemetry_topic, jsonBuffer)) {
    Serial.println("   Published successfully!");
  } else {
    Serial.println("   Publish failed!");
  }
}

void publishAlert() {
  StaticJsonDocument<256> doc;
  
  doc["deviceId"] = device_id;
  doc["type"] = "manual";
  doc["message"] = "Emergency button pressed!";
  doc["bpm"] = (int)currentBPM;
  doc["temp"] = currentTemp;
  doc["gps"] = currentGPS;
  doc["timestamp"] = millis();
  
  char jsonBuffer[256];
  serializeJson(doc, jsonBuffer);
  
  Serial.println("\nPublishing ALERT...");
  Serial.printf("   Topic: %s\n", alert_topic);
  
  if (client.publish(alert_topic, jsonBuffer)) {
    Serial.println("   Alert sent!");
  } else {
    Serial.println("   Alert failed!");
  }
}

// Not connected to a button yet. Call it from loop(), not from an interrupt:
// publishing over the network is too slow for an interrupt handler
void onEmergencyButton() {
  Serial.println("\nEMERGENCY BUTTON PRESSED!");
  publishAlert();
}

/*
 * Planned wiring
 * 
 * MAX30102 (Heart Rate Sensor):
 * - VIN  -> 3.3V
 * - GND  -> GND
 * - SDA  -> GPIO 21 (ESP32 I2C SDA)
 * - SCL  -> GPIO 22 (ESP32 I2C SCL)
 * 
 * MLX90614 (Temperature Sensor):
 * - VIN  -> 3.3V
 * - GND  -> GND
 * - SDA  -> GPIO 21 (shared I2C)
 * - SCL  -> GPIO 22 (shared I2C)
 * 
 * GPS Module (NEO-6M):
 * - VCC  -> 5V
 * - GND  -> GND
 * - TX   -> GPIO 16 (RX2)
 * - RX   -> GPIO 17 (TX2)
 * 
 * Emergency Button:
 * - One side -> GPIO 4
 * - Other side -> GND
 * - Add 10kΩ pull-up resistor
 */
