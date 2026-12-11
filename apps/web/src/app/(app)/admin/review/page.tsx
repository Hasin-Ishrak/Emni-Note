import { redirect } from 'next/navigation';

/** Review moved to the moderation area. Old links land on the new page. */
export default function AdminReviewRedirect(): never {
  redirect('/moderation/review');
}
