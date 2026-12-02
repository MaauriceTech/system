import React from 'react';
import { ShoppingBag, Bike, FileText, Clock, LucideProps } from 'lucide-react';
import { ServiceType } from '../../types';

const SERVICE_ICONS: Record<ServiceType, React.ComponentType<LucideProps>> = {
  Shopping: ShoppingBag,
  Delivery: Bike,
  'Document collection': FileText,
  Queueing: Clock,
};

export interface ServiceCategoryIconProps extends LucideProps {
  serviceType: ServiceType;
}

export const ServiceCategoryIcon: React.FC<ServiceCategoryIconProps> = ({
  serviceType,
  ...props
}) => {
  const IconComponent = SERVICE_ICONS[serviceType] || ShoppingBag;
  return <IconComponent {...props} />;
};
