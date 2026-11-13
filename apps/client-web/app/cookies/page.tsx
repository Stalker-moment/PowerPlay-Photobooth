import type { Metadata } from 'next';
import InformationPage from '../../components/InformationPage';

export const metadata: Metadata = { title: 'Penyimpanan & Cookie | CAM.' };

export default function Page() { return <InformationPage slug="cookies" />; }
