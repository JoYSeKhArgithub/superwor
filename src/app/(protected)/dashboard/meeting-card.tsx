'use client'

import {CircularProgressbar,buildStyles} from 'react-circular-progressbar'
import { Presentation, Upload } from 'lucide-react'
import React, { useState } from 'react'
import {useDropzone} from 'react-dropzone'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { uploadMeetingFile } from '~/lib/supabase'
import useProject from '~/hooks/use-project'
import { api } from '~/trpc/react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { useMutation } from '@tanstack/react-query'
import axios from 'axios'


const MeetingCard = () => {
    const {project} = useProject()
    const processMeeting = useMutation({mutationFn: async(data:{meetingUrl: string,metingId: string,projectId: string})=>{
        const {meetingUrl,metingId,projectId} = data;
        const response = await axios.post('/api/process-meeting',{meetingUrl,metingId,projectId})
        return response.data
    }})

    const [progress,setProgress] = useState(0)
    const router = useRouter()
    const [isUploading,setIsUploading] = useState(false)
    const uploadMeeting = api.project.uploadMeeting.useMutation()
    const {getRootProps,getInputProps} = useDropzone({
        accept: {
            'audio/*': ['.mp3','.wav','.m4a']
        },
        multiple: false,
        maxSize: 50_000_000,
        onDrop: async acceptedFiles => {
            if(!project) return
            setIsUploading(true)
            console.log(acceptedFiles)
            const file = acceptedFiles[0]
            if(!file) return
            const downloadURL = await uploadMeetingFile(file as File,setProgress) as string
            uploadMeeting.mutate({
                projectId: project?.id,
                meetingUrl: downloadURL,
                name: file.name
            },{
                onSuccess: (meeting)=>{
                    toast.success("Meeting uploaded successfully")
                    router.push("/meetings")
                    processMeeting.mutateAsync({meetingUrl: downloadURL,metingId: meeting.id,projectId:project.id})
                },
                onError: ()=>{
                    toast.error("Failed to upload meeting")
                }
            })
            window.alert(downloadURL)
            setIsUploading(false)
        }
    })
  return (
    <Card className='col-span-2 flex flex-col items-center justify-center p-10' {...getRootProps()}>
        {!isUploading && (
            <>
                <Presentation className='h-10 w-10 animate-bounce'/>
                <h3 className='mt-2 text-sm font-semibold text-gray-900'>
                    Create a new Meeting
                </h3>
                <p className='mt-1 text-center text-sm text-gray-500'>
                    Analyses your meeting with Codemacbeth.
                    <br />
                    Powered by AI.
                </p>
                <div className='mt-6'>
                    <Button disabled={isUploading}>
                        <Upload className='-ml-0.5 mr-1.5 h-5 w-5' aria-hidden="true"/>
                        Upload Meeting
                        <input className='hidden' {...getInputProps()}/>
                    </Button>
                </div>
            </>
        )}
        {isUploading && (
            <div className='flex items-center justify-center gap-4'>
                <CircularProgressbar value={progress} text={`${progress}%`} className='size-20' styles={
                    buildStyles({
                        pathColor: '#2563eb',
                        textColor: '#2563eb'
                    })
                }/>
                <p className='text-sm text-gray-500 text-center'>Uploading your meeting...</p>
            </div>
        )}
    </Card>
  )
}

export default MeetingCard

