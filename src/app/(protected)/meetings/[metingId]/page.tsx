import React from 'react'
import IssuesList from './issues-list'

type Props = {
    params: Promise<{metingId: string}>
}

const MeetingDetailsPage = async ({params}: Props) => {
    const {metingId} = await params
  return (
    <IssuesList metingId={metingId}/>
  )
}

export default MeetingDetailsPage
