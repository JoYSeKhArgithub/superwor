'use client'

import { Info } from "lucide-react";
import React from "react";
import { Button } from "~/components/ui/button";
import { Slider } from "~/components/ui/slider";
import { createCheckOutSession } from "~/lib/razerpay";
import { api } from "~/trpc/react";

const BillingPage = ()=>{
    const {data: users} = api.project.getMyCredits.useQuery();
    const [creditsToBuy,setCreditsToBuy] = React.useState<number[]>([100]);
    const creditsToBuyAmmount = creditsToBuy[0]!
    const price = (creditsToBuyAmmount/50).toFixed(2);

    return (
      <div>
        <h1 className="text-xl font-semibold">Billing</h1>
        <div className="h-2"></div>
        <p>
          You currently have <strong>{users?.credits}</strong> credits.
        </p>
        <div className="h-2"></div>
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-blue-700">
          <div className="flex items-center gap-2">
            <Info className="size-4" />
            <p className="text-sm">
              Each credits allows you to index 1 fill in a repository
            </p>
          </div>
          <p className="text-sm">
            E.g. If your project has 100 files. you will need 100 credits to
            index it
          </p>
        </div>
        <div className="h-4"></div>
        <Slider
          defaultValue={[100]}
          max={1000}
          min={10}
          step={10}
          onValueChange={(value) => setCreditsToBuy(value)}
          value={creditsToBuy}
        />
        <div className="h-4"></div>
        <Button
          onClick={() => {
            createCheckOutSession(creditsToBuyAmmount);
          }}
        >
          Buy {creditsToBuyAmmount} credits for ${price}
        </Button>
      </div>
    );
}

export default BillingPage;