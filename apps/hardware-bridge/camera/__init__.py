"""
Camera adapter subsystem for CAM. Hardware Bridge.
Provides Universal Camera Adapter pattern for DSLR (gPhoto2, Canon EDSDK) and OpenCV / Webcam.
"""

from .base import BaseCameraAdapter, CameraStatus, CameraCaptureResult
from .manager import CameraManager

__all__ = ["BaseCameraAdapter", "CameraStatus", "CameraCaptureResult", "CameraManager"]

