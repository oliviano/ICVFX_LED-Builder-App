import { Suspense, useEffect, useMemo, useState } from 'react';
import { useTexture, useVideoTexture } from '@react-three/drei';
import * as THREE from 'three';
import { assetUrl, type Screen } from '@shared/types';
import { generateOutlineGeometry, generateSeamGeometry, generateWallGeometry, placementEuler } from '@/lib/geometry';
import { drawTestPattern, loadLogoFor, patternSpec } from '@/lib/testPattern';
import { useApp } from '@/store';
import { JointsGizmo } from './JointsGizmo';
import { registerNode } from './registry';

/** Largest side of the pattern texture used in the viewport (exports are full resolution). */
const PREVIEW_MAX = 4096;

/** Applies Stretch / Fit-Best (cover) mapping by adjusting the texture transform. */
function useTextureFit(texture: THREE.Texture, screen: Screen) {
  const { textureFit, columns, rows, tileWidth, tileHeight } = screen;

  useEffect(() => {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.center.set(0, 0);

    const apply = () => {
      if (textureFit === 'stretch') {
        texture.repeat.set(1, 1);
        texture.offset.set(0, 0);
        return;
      }
      const wallAspect = (columns * tileWidth) / (rows * tileHeight);
      const img = texture.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
      const w = img?.videoWidth || img?.width || 1;
      const h = img?.videoHeight || img?.height || 1;
      const imageAspect = w / h;
      if (imageAspect > wallAspect) {
        const scaleX = wallAspect / imageAspect;
        texture.repeat.set(scaleX, 1);
        texture.offset.set((1 - scaleX) / 2, 0);
      } else {
        const scaleY = imageAspect / wallAspect;
        texture.repeat.set(1, scaleY);
        texture.offset.set(0, (1 - scaleY) / 2);
      }
    };
    apply();

    // A video may not know its size until metadata arrives.
    const el = texture.image as unknown;
    if (el instanceof HTMLVideoElement) {
      el.addEventListener('loadedmetadata', apply);
      return () => el.removeEventListener('loadedmetadata', apply);
    }
  }, [texture, textureFit, columns, rows, tileWidth, tileHeight]);
}

// LED content is emissive: show it unlit and without tone mapping so colours match the source.
const ContentMaterial = ({ texture }: { texture: THREE.Texture }) => (
  <meshBasicMaterial map={texture} side={THREE.DoubleSide} toneMapped={false} />
);

function ImageContent({ url, screen }: { url: string; screen: Screen }) {
  const texture = useTexture(url);
  useTextureFit(texture, screen);
  return <ContentMaterial texture={texture} />;
}

function VideoContent({ url, screen }: { url: string; screen: Screen }) {
  const texture = useVideoTexture(url, { unsuspend: 'canplay', muted: true, loop: true, start: true });
  useTextureFit(texture, screen);
  return <ContentMaterial texture={texture} />;
}

function PatternContent({ screen }: { screen: Screen }) {
  const media = screen.media;
  const showLogo = media.kind === 'pattern' && media.logo;
  const logoPath = media.kind === 'pattern' ? media.logoPath : undefined;
  const logoMissing = useApp((s) => (logoPath ? s.missing.includes(logoPath) : false));
  const [logo, setLogo] = useState<CanvasImageSource | null>(null);
  useEffect(() => {
    let alive = true;
    void loadLogoFor(media).then((img) => alive && setLogo(img));
    return () => {
      alive = false;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [showLogo, logoPath, logoMissing]);

  const { columns, rows, tileResolutionX, tileResolutionY, tileWidth, tileHeight, name } = screen;
  const labels = media.kind === 'pattern' && media.labels;
  const info = media.kind === 'pattern' && media.info;

  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    drawTestPattern(canvas, patternSpec(screen, PREVIEW_MAX), logo);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
    // The pattern depends only on these fields, not on placement.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, rows, tileResolutionX, tileResolutionY, tileWidth, tileHeight, name, labels, info, logo]);
  useEffect(() => () => texture.dispose(), [texture]);

  // The pattern always maps 1:1 onto the tiles, regardless of the Stretch / Fit setting.
  return <ContentMaterial texture={texture} />;
}

export function ScreenModel({ id }: { id: string }) {
  const screen = useApp((s) => s.screens.find((sc) => sc.id === id));
  const isActive = useApp((s) => s.activeScreenId === id);
  const multiple = useApp((s) => s.screens.length > 1);
  const isCineMode = useApp((s) => s.camera.isCineMode);
  const capturing = useApp((s) => s.capturing);
  const missing = useApp((s) => (screen?.media.kind === 'file' ? s.missing.includes(screen.media.path) : false));
  const setActiveScreen = useApp((s) => s.setActiveScreen);
  const grab = useApp((s) => s.grab);

  const geometry = useMemo(
    () => (screen ? generateWallGeometry(screen) : null),
    // Only shape fields: moving a screen must not rebuild its mesh.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [
      screen?.columns,
      screen?.rows,
      screen?.tileWidth,
      screen?.tileHeight,
      screen?.curveMode,
      screen?.curveAngle,
      screen?.curveAngles,
      screen?.originX,
      screen?.originY,
    ],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const edges = useMemo(() => (geometry ? generateSeamGeometry(geometry) : null), [geometry]);
  useEffect(() => () => edges?.dispose(), [edges]);
  const outline = useMemo(
    () => (geometry && screen ? generateOutlineGeometry(geometry, screen.columns, screen.rows) : null),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [geometry],
  );
  useEffect(() => () => outline?.dispose(), [outline]);

  if (!screen || !geometry || !edges || !outline) return null;

  const media = screen.media;
  const fileUrl = media.kind === 'file' && !missing ? assetUrl(media.path) : null;
  const hasContent = media.kind === 'pattern' || fileUrl !== null;

  return (
    <group
      ref={registerNode(id)}
      position={[screen.posX, screen.posY, screen.posZ]}
      rotation={placementEuler(screen)}
    >
      <mesh
        geometry={geometry}
        castShadow
        receiveShadow
        onClick={(e) => {
          if (isCineMode || e.delta > 4) return; // ignore the end of an orbit drag
          e.stopPropagation();
          setActiveScreen(id);
        }}
        onDoubleClick={(e) => {
          if (isCineMode) return;
          e.stopPropagation();
          grab('screen', id);
        }}
      >
        {media.kind === 'pattern' ? (
          <PatternContent screen={screen} />
        ) : fileUrl && media.kind === 'file' ? (
          <Suspense fallback={<meshStandardMaterial color="#222" side={THREE.DoubleSide} />}>
            {media.type === 'video' ? (
              <VideoContent key={fileUrl} url={fileUrl} screen={screen} />
            ) : (
              <ImageContent key={fileUrl} url={fileUrl} screen={screen} />
            )}
          </Suspense>
        ) : (
          <meshStandardMaterial color="#1a1a1a" roughness={0.2} metalness={0.8} side={THREE.DoubleSide} />
        )}
      </mesh>

      {/* Tile seams while the screen has no content */}
      {!hasContent && (
        <lineSegments geometry={edges}>
          <lineBasicMaterial color="#ffffff" transparent opacity={0.14} />
        </lineSegments>
      )}

      {/* Outline of the screen being edited, when there is more than one. Depth-tested, so objects in front hide it. */}
      {multiple && isActive && !isCineMode && !capturing && (
        <lineSegments geometry={outline}>
          <lineBasicMaterial color="#60a5fa" />
        </lineSegments>
      )}

      {isActive && <JointsGizmo screen={screen} />}
    </group>
  );
}
