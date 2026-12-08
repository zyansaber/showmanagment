import { useEffect, useState } from 'react';
import { get, ref } from 'firebase/database';
import { database } from '@/lib/firebase';
import { yearPath } from '@/lib/showYear';
import { customerExport } from '@/lib/customerDownload';

export default function CustomerApi() {
  const [content, setContent] = useState('Loading 2027 orders…');
  useEffect(() => {
    let active = true;
    const read = async (node: string) => (await get(ref(database, yearPath(node, 2027)))).val();
    Promise.all([read('shows'), read('showOrders')])
      .then(([shows, showOrders]) => {
        if (active) setContent(JSON.stringify(customerExport([{ year: 2027, shows, showOrders }]), null, 2));
      })
      .catch(() => { if (active) setContent('Unable to load 2027 customer orders.'); });
    return () => { active = false; };
  }, []);
  return <main className="p-4"><pre className="whitespace-pre-wrap break-all">{content}</pre></main>;
}
