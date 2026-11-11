import type { Metadata } from 'next';
import InformationPage from '../../components/InformationPage';

export const metadata: Metadata = { title: 'Kebijakan Privasi | CAM.' };

export default function Page() { return <InformationPage slug="privacy" />; }
