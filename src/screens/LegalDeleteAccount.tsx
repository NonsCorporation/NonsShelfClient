'use client'

import LegalDocument, { type LegalSection } from '@/components/legal/LegalDocument'
import { Link } from '@/lib/router'
import { LEGAL } from '../lib/legal'

const link = 'text-nonsprimary hover:underline'

// The public page about deleting an account, which app stores ask for by address.
// What it says is what the server does: see its account module before changing it.
function sections(): LegalSection[] {
  const { service, contactEmail } = LEGAL
  return [
    {
      id: 'how',
      title: '1. How to delete your account',
      body: [
        <>
          <strong>On the website:</strong> sign in, open your profile, choose to edit it, open the <em>Settings</em> tab and pick <em>Delete account</em>.
        </>,
        <>
          <strong>In the {service} app:</strong> open your settings and choose <em>Delete account</em>.
        </>,
        'You type your username to confirm, and your password if you have one. It happens at once and cannot be undone. A Horizon subscription is cancelled immediately.',
        contactEmail ? (
          <>
            If you can’t sign in, reset your password first, or write to{' '}
            <a href={`mailto:${contactEmail}`} className={link}>{contactEmail}</a> from the address of your account and we will delete it.
          </>
        ) : (
          'If you can’t sign in, reset your password first.'
        ),
      ],
    },
    {
      id: 'deleted',
      title: '2. What is deleted',
      body: [
        'Your email address, username, name, password, Google sign-in link, photo, banner, bio and location.',
        'Your shelves, ratings, reviews, reading and watching progress, activity, posts, comments (with the replies under them), likes, lists, collections, bingo games, ideas, friends and follows, notifications and settings.',
        'The text of the messages you sent. In a chat with other people, an empty “deleted message” stays in its place.',
      ],
    },
    {
      id: 'kept',
      title: '3. What is kept',
      body: [
        'Payment records, for as long as tax and accounting law requires.',
        'Things other people are part of, without your name: challenges and bingo boards they joined, group chats, and official lists.',
        'Books, films and other catalog entries or corrections you contributed, without your name.',
        'Our recommendation system may still hold the ratings and shelf entries it learned from, filed under an internal number with no name or email.',
        <>
          Copies in backups, until the backups are overwritten. See the <Link to="/legal/privacy" className={link}>Privacy policy</Link>.
        </>,
      ],
    },
    {
      id: 'library',
      title: '4. Only want to clear your library?',
      body: ['“Delete my library”, next to “Delete account”, removes your shelves, ratings, reviews and activity and keeps the account.'],
    },
  ]
}

export default function LegalDeleteAccount() {
  return (
    <LegalDocument
      title="Deleting your account"
      summary={[
        'You can delete your account yourself, on the website or in the app.',
        'Your personal details and what you added are removed at once.',
        'A few things are kept: payment records, and shared content without your name.',
      ]}
      sections={sections()}
    />
  )
}
