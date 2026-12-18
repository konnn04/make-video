import { lazy, Suspense } from 'react';
import { useRoutePath } from '@/lib/router';

const EditorWorkspace = lazy(() => import('@/features/editor/EditorWorkspace'));
const ThreeDevInspector = lazy(() => import('@/features/dev-three/ThreeDevInspector'));
const FxDevInspector = lazy(() => import('@/features/dev-fx/FxDevInspector'));

function LoadingScreen({ message }: { message: string }) {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#0B0D12] text-xs text-slate-400">
      {message}
    </div>
  );
}

export function App() {
  const route = useRoutePath();

  if (route === '/dev/three') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang khởi tạo trình kiểm tra Three.js..." />}>
        <ThreeDevInspector />
      </Suspense>
    );
  }

  if (route === '/dev/fx') {
    return (
      <Suspense fallback={<LoadingScreen message="Đang khởi tạo phòng thử nghiệm FX Shader..." />}>
        <FxDevInspector />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<LoadingScreen message="Đang khởi tạo TemplateStudio..." />}>
      <EditorWorkspace />
    </Suspense>
  );
}
