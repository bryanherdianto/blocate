// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./IDeviceRegistry.sol";

/**
 * @title DeviceRegistry
 * @notice Links each patient's device to a guardian's wallet
 */
contract DeviceRegistry is IDeviceRegistry {
    
    // ============ State Variables ============
    
    /// @dev Mapping from deviceId to Device struct
    mapping(string => Device) private devices;
    
    /// @dev Mapping from guardian address to their device IDs
    mapping(address => string[]) private guardianDevices;
    
    /// @dev Mapping from patient address to their device IDs
    mapping(address => string[]) private patientDevices;
    
    /// @dev Mapping from guardian address to their display name
    mapping(address => string) public guardianNames;
    
    /// @dev Total number of registered devices
    uint256 public totalDevices;
    
    // ============ Modifiers ============
    
    modifier onlyPatient(string memory deviceId) {
        require(
            devices[deviceId].patient == msg.sender,
            "DeviceRegistry: Only patient can perform this action"
        );
        _;
    }
    
    modifier deviceExists(string memory deviceId) {
        require(
            devices[deviceId].patient != address(0),
            "DeviceRegistry: Device not registered"
        );
        _;
    }
    
    modifier deviceActive(string memory deviceId) {
        require(
            devices[deviceId].isActive,
            "DeviceRegistry: Device is not active"
        );
        _;
    }
    
    // ============ Core Functions ============
    
    /**
     * @notice Register a new IoT device
     * @dev The caller becomes the patient
     * @param deviceId Unique device identifier (ESP32 UUID)
     * @param guardian Wallet address of the guardian
     * @param fullName Patient's full name
     * @param age Patient's age
     * @param homeLocation Patient's home GPS coordinates "lat,long"
     */
    function registerDevice(
        string memory deviceId,
        address guardian,
        string memory fullName,
        uint8 age,
        string memory homeLocation
    ) external override {
        _registerDeviceFor(deviceId, msg.sender, guardian, fullName, age, homeLocation);
    }
    
    /**
     * @notice Register a device on behalf of a patient
     * @dev Called by PatientMonitor. The patient argument is trusted: the caller is not checked
     * @param deviceId Unique device identifier
     * @param patient Patient address
     * @param guardian Guardian address
     * @param fullName Patient's full name
     * @param age Patient's age
     * @param homeLocation Patient's home GPS coordinates "lat,long"
     */
    function registerDeviceFor(
        string memory deviceId,
        address patient,
        address guardian,
        string memory fullName,
        uint8 age,
        string memory homeLocation
    ) external {
        _registerDeviceFor(deviceId, patient, guardian, fullName, age, homeLocation);
    }
    
    /**
     * @dev Shared by registerDevice and registerDeviceFor
     */
    function _registerDeviceFor(
        string memory deviceId,
        address patient,
        address guardian,
        string memory fullName,
        uint8 age,
        string memory homeLocation
    ) internal {
        require(
            devices[deviceId].patient == address(0),
            "DeviceRegistry: Device already registered"
        );
        require(
            guardian != address(0),
            "DeviceRegistry: Invalid guardian address"
        );
        require(
            patient != address(0),
            "DeviceRegistry: Invalid patient address"
        );
        require(
            bytes(deviceId).length >= 8,
            "DeviceRegistry: Device ID too short (min 8 chars)"
        );
        
        devices[deviceId] = Device({
            deviceId: deviceId,
            patient: patient,
            guardian: guardian,
            fullName: fullName,
            age: age,
            homeLocation: homeLocation,
            isActive: true,
            registeredAt: block.timestamp
        });
        
        guardianDevices[guardian].push(deviceId);
        patientDevices[patient].push(deviceId);
        
        totalDevices++;
        
        emit DeviceRegistered(deviceId, patient, guardian, block.timestamp);
    }
    
    /**
     * @notice Change the guardian for a device
     * @dev Only the patient can change their guardian
     * @param deviceId Device to update
     * @param newGuardian New guardian wallet address
     */
    function changeGuardian(
        string memory deviceId,
        address newGuardian
    ) external override onlyPatient(deviceId) deviceExists(deviceId) {
        require(
            newGuardian != address(0),
            "DeviceRegistry: Invalid guardian address"
        );
        
        address oldGuardian = devices[deviceId].guardian;
        devices[deviceId].guardian = newGuardian;
        
        guardianDevices[newGuardian].push(deviceId);
        
        emit GuardianChanged(deviceId, oldGuardian, newGuardian, block.timestamp);
    }
    
    /**
     * @notice Change guardian on behalf of patient (called from PatientMonitor)
     * @param deviceId Device to update
     * @param newGuardian New guardian wallet address
     * @param patient Address to compare with the registered patient. The caller is not checked
     */
    function changeGuardianFor(
        string memory deviceId,
        address newGuardian,
        address patient
    ) external deviceExists(deviceId) {
        require(
            devices[deviceId].patient == patient,
            "DeviceRegistry: Only patient can change guardian"
        );
        require(
            newGuardian != address(0),
            "DeviceRegistry: Invalid guardian address"
        );
        
        address oldGuardian = devices[deviceId].guardian;
        devices[deviceId].guardian = newGuardian;
        
        guardianDevices[newGuardian].push(deviceId);
        
        emit GuardianChanged(deviceId, oldGuardian, newGuardian, block.timestamp);
    }
    
    /**
     * @notice Deactivate a device
     * @dev Only the patient or guardian can call this
     * @param deviceId Device to deactivate
     */
    function deactivateDevice(
        string memory deviceId
    ) external override deviceExists(deviceId) {
        Device memory device = devices[deviceId];
        require(
            device.patient == msg.sender || 
            device.guardian == msg.sender,
            "DeviceRegistry: Not authorized"
        );
        
        devices[deviceId].isActive = false;
        
        emit DeviceDeactivated(deviceId, block.timestamp);
    }
    
    // ============ View Functions ============
    
    /**
     * @notice Get device information
     * @param deviceId Device identifier
     * @return Device struct with all device details
     */
    function getDevice(
        string memory deviceId
    ) external view override returns (Device memory) {
        return devices[deviceId];
    }
    
    /**
     * @notice Get all devices for a guardian
     * @param guardian Guardian wallet address
     * @return Array of device IDs
     */
    function getGuardianDevices(
        address guardian
    ) external view returns (string[] memory) {
        return guardianDevices[guardian];
    }
    
    /**
     * @notice Get all devices for a patient
     * @param patient Patient wallet address
     * @return Array of device IDs
     */
    function getPatientDevices(
        address patient
    ) external view returns (string[] memory) {
        return patientDevices[patient];
    }
    
    /**
     * @notice Check if device is registered
     * @param deviceId Device identifier
     * @return True if registered
     */
    function isDeviceRegistered(
        string memory deviceId
    ) external view override returns (bool) {
        return devices[deviceId].patient != address(0);
    }
    
    /**
     * @notice Check if device is active
     * @param deviceId Device identifier
     * @return True if active
     */
    function isDeviceActive(
        string memory deviceId
    ) external view override returns (bool) {
        return devices[deviceId].isActive;
    }
    
    /**
     * @notice Get device guardian address
     * @param deviceId Device identifier
     * @return Guardian wallet address
     */
    function getDeviceGuardian(
        string memory deviceId
    ) external view returns (address) {
        return devices[deviceId].guardian;
    }
    
    /**
     * @notice Get device patient address
     * @param deviceId Device identifier
     * @return Patient wallet address
     */
    function getDevicePatient(
        string memory deviceId
    ) external view returns (address) {
        return devices[deviceId].patient;
    }
    
    /**
     * @notice Set display name for guardian
     * @dev Saved for msg.sender, which is PatientMonitor when the call is forwarded
     * @param name Display name (e.g., "Dr. Smith", "Mom", "John Doe")
     */
    function setGuardianName(string memory name) external {
        require(
            bytes(name).length > 0,
            "DeviceRegistry: Name cannot be empty"
        );
        require(
            bytes(name).length <= 50,
            "DeviceRegistry: Name too long (max 50 chars)"
        );
        
        guardianNames[msg.sender] = name;
        
        emit GuardianNameSet(msg.sender, name, block.timestamp);
    }
    
    /**
     * @notice Get guardian's display name
     * @param guardian Guardian wallet address
     * @return Display name or empty string if not set
     */
    function getGuardianName(
        address guardian
    ) external view returns (string memory) {
        return guardianNames[guardian];
    }
    
    /**
     * @dev Reject ETH sent by mistake
     */
    receive() external payable {
        revert("DeviceRegistry: ETH not accepted");
    }
}
