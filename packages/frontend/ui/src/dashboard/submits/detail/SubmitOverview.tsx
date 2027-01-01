"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  MessageSquare,
} from "lucide-react";
import { useGetSubmitMembersQuery } from "@com.synergy/frontend-backend-dashboard/membersApi";
import {
  OtherCompanyProject,
  useAccess,
} from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useState } from "react";
import { ActionButton } from "../../offers/fields";
import { CustomerProgressPage } from "../../portal/customer/CustomerProgressPage";
import { CustomerStart } from "../../portal/customer/CustomerStart";
import { AskedRequests } from "../../requests/AskedRequests";
import { OfficeRequests } from "../../requests/OfficeRequests";
import { ProjectProcesses } from "../../processes/ProjectProcesses";
import { AssistantSlot } from "../../assistant/AssistantProvider";
import { Card } from "../../shared/page/Card";
import { focusRing, linkClasses } from "../../shared/page/classes";
import { DetailList } from "../../shared/page/DetailList";
import { SharedExtraServices } from "../../orders/SharedExtraServices";
import { stepParticipants } from "../../steps/stepParticipants";
import { keyFacts } from "../answers/readAnswers";
import { getSubmitFormInputValueByUid } from "../submitFilters";
import { AppointmentCard } from "./AppointmentCard";
import { useContext } from "react";
import { ProjectTasksCard } from "../../daily/ProjectTasksCard";
import { ContactCard } from "./ContactCard";
import { NextStepCard } from "./NextStepCard";
import { SubmitPage } from "./SubmitPage";
import { useSubmitPage } from "./useSubmitPage";
import { useT } from "../../shared/language/useT";

const Skeleton = () => {
  const t = useT();
  return (
    <div role="status" className="grid animate-pulse gap-4 lg:grid-cols-3">
      <span className="sr-only">{t("Wird geladen…")}</span>
      <div className="h-56 rounded-xl bg-gray-200 lg:col-span-2" />
      <div className="h-56 rounded-xl bg-gray-200" />
    </div>
  );
};

/**
 * „Übersicht“, the first page of an Anfrage: what comes next, whom to ask,
 * the appointment and what it is about.
 */
export const SubmitOverview = ({
  params: { id },
}: {
  params: { id: string };
}) => {
  const t = useT();
  const {
    submit,
    steps,
    progress,
    isProgressLoading,
    isOffice,
    isCustomer,
    maySetStep,
    role,
  } = useSubmitPage(id);
  const { isOn } = useFeatures();
  const [isPreview, setIsPreview] = useState(false);
  const { canSeeContacts, canSearchUsers } = useAccess();
  // „Kontakte“ of the company the person works in, not of another one.
  const isElsewhere = !!useContext(OtherCompanyProject);
  const { data: members } = useGetSubmitMembersQuery(id);

  const answer = (uid: string) => getSubmitFormInputValueByUid(submit, uid);
  const currentStep = steps?.find(
    (step) => String(step._id) === progress.currentStepId
  );
  const facts = keyFacts(submit, t);

  const hasProgress = isOn("customerProgress");
  const hasRequests = isOn("customerRequests");
  const hasCustomerPage = hasProgress || isOn("customerView");
  if (hasCustomerPage && !isProgressLoading && submit) {
    if (isCustomer || isPreview) {
      return (
        <SubmitPage submitId={id}>
          {isPreview && (
            <div className="mb-4 flex max-w-2xl flex-wrap items-center justify-between gap-2 text-sm text-gray-900">
              {t("So sieht es der Kunde.")}
              <ActionButton onClick={() => setIsPreview(false)}>
                {t("Zurück zur Übersicht")}
              </ActionButton>
            </div>
          )}
          {hasProgress ? (
            <CustomerProgressPage submitId={id} isPreview={isPreview} />
          ) : (
            <>
              {hasRequests && (
                <AskedRequests
                  submitId={id}
                  isPreview={isPreview}
                  className="mb-4 max-w-2xl"
                />
              )}
              <CustomerStart submitId={id} />
            </>
          )}
        </SubmitPage>
      );
    }
  }

  return (
    <SubmitPage submitId={id}>
      {isProgressLoading ? (
        <Skeleton />
      ) : submit ? (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start">
          <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-4">
            {hasRequests && (
              <AskedRequests submitId={id} className="order-first" />
            )}
            <NextStepCard
              submitId={id}
              progress={progress}
              participants={stepParticipants(
                currentStep?.members,
                members?.data?.users
              )}
              currentStep={currentStep}
              isCustomer={isCustomer}
              maySetStep={maySetStep}
              closingHref={
                role === "office" && isOn("projectClosing")
                  ? `/dashboard/submits/${id}/abschluss`
                  : undefined
              }
              className="order-1"
            />
            {isCustomer && (
              <SharedExtraServices submitId={id} className="order-2" />
            )}
            {hasRequests && role === "office" && (
              <OfficeRequests submitId={id} className="order-2" />
            )}
            {isOn("processes") && role === "office" && (
              <ProjectProcesses submitId={id} className="order-2" />
            )}
            <AppointmentCard submitId={id} className="order-3" />
            <Card
              title={t("Das Wichtigste aus der Anfrage")}
              icon={ClipboardList}
              className="order-4"
            >
              <DetailList rows={facts} />
              <Link
                href={`/dashboard/submits/${id}/angaben`}
                className={`mt-2 inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
              >
                {t("Alle Angaben ansehen")}
              </Link>
            </Card>
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            <AssistantSlot className="order-2" />
            {role === "office" && hasCustomerPage && (
              <ActionButton
                className="order-last lg:order-first"
                onClick={() => setIsPreview(true)}
              >
                {t("Ansicht des Kunden")}
              </ActionButton>
            )}
            <ContactCard
              customer={{
                name: answer("submit-form-name"),
                phone: answer("submit-form-telephone"),
                email: submit.emailAddress || answer("submit-form-email"),
                address: answer("submit-form-textarea-address"),
              }}
              company={submit.company?.contact ?? undefined}
              isOffice={isOffice}
              isCustomer={isCustomer}
              contactId={
                isOn("contacts") &&
                canSeeContacts &&
                !isElsewhere &&
                submit.contactId
                  ? String(submit.contactId)
                  : undefined
              }
              className="order-2"
            />
            {isOn("allTasks") && canSearchUsers && !isElsewhere && (
              <ProjectTasksCard submitId={id} className="order-4" />
            )}
            <Card title={t("Austausch")} icon={FolderOpen} className="order-5">
              <ul className="-mx-2">
                {[
                  {
                    href: "chats",
                    icon: MessageSquare,
                    label: t("Nachrichten"),
                    text: t("Schreiben und nachlesen"),
                  },
                  {
                    href: "vaults",
                    icon: FileText,
                    label: t("Dokumente"),
                    text: t("Pläne, Fotos und Unterlagen"),
                  },
                ].map(({ href, icon: Icon, label, text }) => (
                  <li key={href}>
                    <Link
                      href={`/dashboard/submits/${id}/${href}`}
                      className={`flex min-h-[56px] items-center gap-3 rounded-lg px-2 py-2 hover:bg-gray-50 ${focusRing}`}
                    >
                      <Icon
                        className="h-5 w-5 shrink-0 text-gray-500"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-gray-900">
                          {t(label)}
                        </span>
                        <span className="block text-sm text-gray-600">
                          {t(text)}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-gray-400"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      ) : null}
    </SubmitPage>
  );
};

export default SubmitOverview;
