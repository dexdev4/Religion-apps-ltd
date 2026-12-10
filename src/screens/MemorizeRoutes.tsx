import { Route, Routes } from 'react-router-dom';
import { MemorizeList, MemorizeVerse } from './Memorize';

export default function MemorizeRoutes() {
  return (
    <Routes>
      <Route index element={<MemorizeList />} />
      <Route path=":id" element={<MemorizeVerse />} />
    </Routes>
  );
}
