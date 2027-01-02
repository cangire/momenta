import unittest

from select_apple import choose


class DeviceSelection(unittest.TestCase):
    def test_no_substitution(self):
        se = {"name": "iPhone SE (3rd generation)", "udid": "se", "isAvailable": True}
        devices = {"com.apple.CoreSimulator.SimRuntime.iOS-26-5": [se]}
        with self.assertRaises(RuntimeError):
            choose(devices, "ios-se")
        devices["com.apple.CoreSimulator.SimRuntime.iOS-18-5"] = [se]
        self.assertEqual(choose(devices, "ios-se")["udid"], "se")
        with self.assertRaises(RuntimeError):
            choose(devices, "ipad")

    def test_ipad_requires_available_tablet(self):
        devices = {
            "com.apple.CoreSimulator.SimRuntime.iOS-26-2": [
                {"name": "iPad (A16)", "udid": "ok", "isAvailable": True}
            ],
            "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [
                {"name": "iPad (A16)", "udid": "gone", "isAvailable": False}
            ],
        }
        self.assertEqual(choose(devices, "ipad")["udid"], "ok")
