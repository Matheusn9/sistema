import { createFileRoute } from '@tanstack/react-router';
import { Wms } from '@/components/wms';

export const Route = createFileRoute('/')({ component: Wms });
