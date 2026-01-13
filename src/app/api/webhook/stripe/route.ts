// /api/webhook/stripe

import { headers } from "next/headers";
import { NextResponse,NextRequest } from "next/server";
import Stripe from "stripe";
import dotenv from 'dotenv';

import { db } from "~/server/db";

dotenv.config();
const stripe = new Stripe(process.env.STRIPE_PAYMENT_SECRET_KEY!,{
    apiVersion: '2025-12-15.clover'
})
export async function POST(request: Request){
     console.log(
       "📥 Stripe webhook received at:",
       new Date().toISOString(),
       request,
     );
    const body = await request.text();
    console.log("📄 Webhook body:", body);
    const signature = (await headers()).get("stripe-signature") as string;
    let event: Stripe.Event

    try {
        event = stripe.webhooks.constructEvent(body,signature,process.env.STRIPE_PAYMENT_WEBHOOK_SECRET!);
    } catch (error) {
        console.log(" Error verifying Stripe webhook signature:", error);
        return NextResponse.json({error: 'Invalid signature'},{status: 400});
    }

    const session = event.data.object as Stripe.Checkout.Session

    console.log(event.type);

    if(event.type === 'checkout.session.completed'){
        const credits = Number(session.metadata?.["credits"]);
        const userId = session.client_reference_id
        if(!userId || !credits){
            return NextResponse.json({error: 'Missing user Id or Credits'},{status: 400});
        }
        await db.stripeTransaction.create({
            data: {userId,credits}
        })
        await db.user.update({
            where: {id: userId}, data: {
                credits:{
                    increment: credits
                }
            }
        })
        return NextResponse.json({message: 'Credits added successfully'}, {status: 200});
    }

    return NextResponse.json({message: 'Hello, World!'})
}