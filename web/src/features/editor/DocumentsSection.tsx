import { DocumentType, type SupportingDocument } from '@onboarding/shared';
import { Button } from 'antd';
import { DateField, SelectField, TextField } from '../../components/form/fields';
import { FormSection, RepeatedItem } from '../../components/form/FormSection';
import { blankDocument } from './caseDraft';

const MAX_DOCUMENTS = 30;

interface Props {
  documents: SupportingDocument[];
  onChange: (next: SupportingDocument[]) => void;
}

export const DocumentsSection = ({ documents, onChange }: Props) => (
  <FormSection title="Supporting documents">
    {documents.map((document, index) => {
      const path = `documents.${index}`;
      const set = (part: Partial<SupportingDocument>) =>
        onChange(documents.map((item, position) => (position === index ? { ...item, ...part } : item)));
      return (
        <RepeatedItem key={index} noun="document" index={index} onRemove={() => onChange(documents.filter((_, position) => position !== index))}>
          <SelectField label="Type" path={`${path}.type`} value={document.type} options={DocumentType.options} onChange={(type) => set({ type })} />
          <SelectField label="Status" path={`${path}.status`} value={document.status} options={['verified', 'unverified', 'illegible']} onChange={(status) => set({ status })} />
          <TextField label="File name" path={`${path}.fileName`} value={document.fileName} onChange={(value) => set({ fileName: value ?? '' })} />
          <DateField label="Issued on" path={`${path}.issuedOn`} value={document.issuedOn} onChange={(issuedOn) => set({ issuedOn })} />
          <TextField label="Name shown" path={`${path}.nameOnDocument`} value={document.nameOnDocument} onChange={(nameOnDocument) => set({ nameOnDocument })} />
          <TextField label="Address shown" path={`${path}.addressOnDocument`} value={document.addressOnDocument} onChange={(addressOnDocument) => set({ addressOnDocument })} />
        </RepeatedItem>
      );
    })}
    <Button className="mb-3" disabled={documents.length >= MAX_DOCUMENTS} onClick={() => onChange([...documents, blankDocument()])}>
      Add document
    </Button>
  </FormSection>
);
