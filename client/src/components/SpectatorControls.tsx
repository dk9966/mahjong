"use client";

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface SpectatorControlsProps {
  enabled: boolean;
  movementSpeed?: number;
  mouseSensitivity?: number;
}

export function SpectatorControls({ 
  enabled, 
  movementSpeed = 8,
  mouseSensitivity = 0.002 
}: SpectatorControlsProps) {
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const isPointerLockedRef = useRef(false);
  const eulerRef = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const velocityRef = useRef(new THREE.Vector3());

  // Initialize camera rotation
  useEffect(() => {
    if (enabled) {
      eulerRef.current.setFromQuaternion(camera.quaternion);
    }
  }, [enabled, camera]);

  // Keyboard event handlers
  useEffect(() => {
    if (!enabled) {
      keysRef.current.clear();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['w', 'a', 's', 'd', ' ', 'shift'].includes(key)) {
        keysRef.current.add(key);
        event.preventDefault();
      }
      // Exit pointer lock on Escape
      if (event.key === 'Escape' && document.pointerLockElement) {
        document.exitPointerLock();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      keysRef.current.delete(key);
      if (key === ' ') {
        keysRef.current.delete(' ');
      }
      if (event.key === 'Shift') {
        keysRef.current.delete('shift');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      keysRef.current.clear();
    };
  }, [enabled]);

  // Mouse movement handler
  useEffect(() => {
    if (!enabled) {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      if (!isPointerLockedRef.current) return;

      const movementX = event.movementX || 0;
      const movementY = event.movementY || 0;

      eulerRef.current.setFromQuaternion(camera.quaternion);
      eulerRef.current.y -= movementX * mouseSensitivity;
      eulerRef.current.x -= movementY * mouseSensitivity;

      // Clamp pitch to prevent flipping
      eulerRef.current.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, eulerRef.current.x));

      camera.quaternion.setFromEuler(eulerRef.current);
    };

    const handlePointerLockChange = () => {
      isPointerLockedRef.current = document.pointerLockElement !== null;
    };

    const handleClick = () => {
      if (enabled && !isPointerLockedRef.current) {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          canvas.requestPointerLock().catch(() => {
            // Pointer lock failed, continue without it
          });
        }
      }
    };

    // Request pointer lock when enabled
    const canvas = document.querySelector('canvas');
    if (canvas && enabled) {
      canvas.addEventListener('click', handleClick);
    }

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('pointerlockchange', handlePointerLockChange);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      if (canvas) {
        canvas.removeEventListener('click', handleClick);
      }
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    };
  }, [enabled, camera, mouseSensitivity]);

  // Update camera position each frame
  useFrame((_, delta) => {
    if (!enabled) return;

    velocityRef.current.set(0, 0, 0);

    // Forward/backward (W/S)
    if (keysRef.current.has('w')) {
      velocityRef.current.z -= 1;
    }
    if (keysRef.current.has('s')) {
      velocityRef.current.z += 1;
    }

    // Left/right strafe (A/D)
    if (keysRef.current.has('a')) {
      velocityRef.current.x -= 1;
    }
    if (keysRef.current.has('d')) {
      velocityRef.current.x += 1;
    }

    // Up/down (Space/Shift)
    if (keysRef.current.has(' ')) {
      velocityRef.current.y += 1;
    }
    if (keysRef.current.has('shift')) {
      velocityRef.current.y -= 1;
    }

    // Normalize velocity to prevent faster diagonal movement
    if (velocityRef.current.length() > 0) {
      velocityRef.current.normalize();
    }

    // Apply movement relative to camera direction
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    
    const right = new THREE.Vector3();
    right.setFromMatrixColumn(camera.matrix, 0);
    right.normalize();

    const forward = new THREE.Vector3();
    forward.setFromMatrixColumn(camera.matrix, 2);
    forward.normalize();
    forward.multiplyScalar(-velocityRef.current.z);

    right.multiplyScalar(velocityRef.current.x);
    
    const up = new THREE.Vector3(0, 1, 0);
    up.multiplyScalar(velocityRef.current.y);

    const moveVector = new THREE.Vector3();
    moveVector.add(forward);
    moveVector.add(right);
    moveVector.add(up);
    moveVector.multiplyScalar(movementSpeed * delta);

    camera.position.add(moveVector);
  });

  return null;
}
