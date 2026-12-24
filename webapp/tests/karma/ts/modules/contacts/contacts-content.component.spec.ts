import { ComponentFixture, TestBed, fakeAsync, flush, waitForAsync } from '@angular/core/testing';
import { MatIconModule } from '@angular/material/icon';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { expect } from 'chai';
import sinon from 'sinon';
import * as moment from 'moment';
import 'moment/locale/ne';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateFakeLoader, TranslateLoader, TranslateModule } from '@ngx-translate/core';

import { ContactsContentComponent } from '@mm-modules/contacts/contacts-content.component';
import { ContactsActions } from '@mm-actions/contacts';
import { Selectors } from '@mm-selectors/index';
import { ResourceIconPipe } from '@mm-pipes/resource-icon.pipe';
import { CustomResourceService } from '@mm-services/custom-resource.service';
import { DbService } from '@mm-services/db.service';
import { ChangesService } from '@mm-services/changes.service';
import { ContactChangeFilterService } from '@mm-services/contact-change-filter.service';
import { XmlFormsService } from '@mm-services/xml-forms.service';
import { ModalService } from '@mm-services/modal.service';
import { GlobalActions } from '@mm-actions/global';
import { SettingsService } from '@mm-services/settings.service';
import { UserSettingsService } from '@mm-services/user-settings.service';
import { SessionService } from '@mm-services/session.service';
import { ContactTypesService } from '@mm-services/contact-types.service';
import { ResponsiveService } from '@mm-services/responsive.service';
import { ContactMutedService } from '@mm-services/contact-muted.service';
import { MutingTransition } from '@mm-services/transitions/muting.transition';
import { FastActionButtonService } from '@mm-services/fast-action-button.service';
import { FastActionButtonComponent } from '@mm-components/fast-action-button/fast-action-button.component';
import { AuthService } from '@mm-services/auth.service';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { SearchTelemetryService } from '@mm-services/search-telemetry.service';
import { CONTACT_TYPES, DOC_TYPES } from '@medic/constants';

moment.locale('en');

describe('Contacts content component', () => {
  let component: ContactsContentComponent;
  let fixture: ComponentFixture<ContactsContentComponent>;
  let store: MockStore;
  let activatedRoute;
  let router;
  let changesService;
  let contactChangeFilterService;
  let selectedContact;
  let xmlFormsService;
  let modalService;
  let globalActions;
  let settingsService;
  let userSettingsService;
  let sessionService;
  let contactTypesService;
  let responsiveService;
  let contactMutedService;
  let fastActionButtonService;
  let searchTelemetryService;
  let mutingTransition;
  let settings;

  beforeEach(waitForAsync(() => {
    changesService = { subscribe: sinon.stub().returns({ unsubscribe: sinon.stub() }) };
    contactChangeFilterService = {
      matchContact: sinon.stub(),
      isRelevantChange: sinon.stub(),
      isDeleted: sinon.stub(),
      // dependency-free predicate: use the real logic so filter tests can exercise realistic docs
      isVisitReport: ContactChangeFilterService.prototype.isVisitReport,
    };
    settings = {};
    settingsService = { get: sinon.stub().resolves(settings) };
    xmlFormsService = { subscribe: sinon.stub().returns({ unsubscribe: sinon.stub() }) };
    modalService = { show: sinon.stub() };
    sessionService = {
      isAdmin: sinon.stub().returns(false),
      isOnlineOnly: sinon.stub().returns(false),
    };
    userSettingsService = {
      get: sinon.stub().resolves({ facility_id: 'district-123' })
    };
    contactTypesService = {
      getChildren: sinon.stub().resolves([
        {
          id: 'childType',
          icon: 'icon'
        }
      ]),
      getAll: sinon.stub().resolves([]),
      includes: sinon.stub()
    };
    globalActions = {
      unsetSelected: sinon.spy(GlobalActions.prototype, 'unsetSelected'),
    };
    mutingTransition = { isUnmuteForm: sinon.stub() };
    contactMutedService = { getMuted: sinon.stub() };
    fastActionButtonService = { getContactRightSideActions: sinon.stub() };
    searchTelemetryService = { recordContactSearch: sinon.stub() };

    selectedContact = {
      doc: {},
      type: {},
      summary: {},
      children: [],
      tasks: [],
      reports: []
    };
    const mockedSelectors = [
      { selector: Selectors.getSelectedContact, value: selectedContact },
      { selector: Selectors.getForms, value: [] },
      { selector: Selectors.getLoadingContent, value: false },
      { selector: Selectors.getLoadingSelectedContactReports, value: false },
      { selector: Selectors.getContactsLoadingSummary, value: false },
      { selector: Selectors.getSelectedContactDoc, value: selectedContact.doc },
      { selector: Selectors.getSelectedContactChildren, value: null },
      { selector: Selectors.getFilters, value: {} },
    ];
    activatedRoute = { params: of({}), snapshot: { params: {} } };
    router = { navigate: sinon.stub(), events: { pipe: sinon.stub().returns({ subscribe: sinon.stub() }) } };
    responsiveService = { isMobile: sinon.stub() };

    return TestBed
      .configureTestingModule({
        imports: [
          TranslateModule.forRoot({ loader: { provide: TranslateLoader, useClass: TranslateFakeLoader } }),
          MatIconModule,
          ContactsContentComponent,
          ResourceIconPipe,
          FastActionButtonComponent,
        ],
        providers: [
          provideMockStore({ selectors: mockedSelectors }),
          { provide: ActivatedRoute, useValue: activatedRoute },
          { provide: Router, useValue: router },
          { provide: ResourceIconPipe, useValue: { transform: sinon.stub() } },
          { provide: CustomResourceService, useValue: { getImg: sinon.stub() } },
          { provide: DbService, useValue: { get: () => ({ getAttachment: sinon.stub().resolves() }) } },
          { provide: ContactChangeFilterService, useValue: contactChangeFilterService },
          { provide: ChangesService, useValue: changesService },
          { provide: ChangesService, useValue: changesService },
          { provide: SettingsService, useValue: settingsService },
          { provide: UserSettingsService, useValue: userSettingsService },
          { provide: SessionService, useValue: sessionService },
          { provide: ContactTypesService, useValue: contactTypesService },
          { provide: XmlFormsService, useValue: xmlFormsService },
          { provide: ModalService, useValue: modalService },
          { provide: ResponsiveService, useValue: responsiveService },
          { provide: ContactMutedService, useValue: contactMutedService },
          { provide: MutingTransition, useValue: mutingTransition },
          { provide: FastActionButtonService, useValue: fastActionButtonService },
          { provide: SearchTelemetryService, useValue: searchTelemetryService },
          { provide: AuthService, useValue: { has: sinon.stub() } },
          { provide: MatBottomSheet, useValue: { open: sinon.stub() } },
          { provide: MatDialog, useValue: { open: sinon.stub() } },
        ]
      })
      .compileComponents()
      .then(() => {
        fixture = TestBed.createComponent(ContactsContentComponent);
        component = fixture.componentInstance;
        store = TestBed.inject(MockStore);
        fixture.detectChanges();
      });
  }));

  afterEach(() => {
    store.resetSelectors();
    sinon.restore();
  });

  it('should create ContactsContentComponent', () => {
    expect(component).to.exist;
  });

  it('renders mm-contact-profile-image in the profile heading', () => {
    selectedContact.doc = { _id: 'c-1', name: 'Amina' };
    selectedContact.type = { icon: 'medic-person' };
    store.overrideSelector(Selectors.getSelectedContact, selectedContact);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row.heading mm-contact-profile-image')).to.exist;
  });

  it('ngOnDestroy() should unsubscribe from observables and reset state', () => {
    const unsubscribeSpy = sinon.spy(component.subscriptions, 'unsubscribe');
    const clearSelectionStub = sinon.stub(ContactsActions.prototype, 'clearSelection');
    sinon.resetHistory();

    component.ngOnDestroy();

    expect(unsubscribeSpy.calledOnce).to.be.true;
    expect(clearSelectionStub.calledOnce).to.be.true;
  });

  describe('load the user home place on mobile', () => {
    it(`should not load the user's home place when on mobile`, fakeAsync(() => {
      const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
      store.overrideSelector(Selectors.getUserFacilityIds, [ 'homeplace' ]);
      responsiveService.isMobile.returns(true);
      activatedRoute.params = of({});
      activatedRoute.snapshot.params = {};
      component.ngOnInit();
      flush();

      expect(selectContact.callCount).to.equal(0);
      expect(!!component.summaryErrorStack).to.be.false;
    }));
  });

  it(`should not load the user's home place when a param id is set`, fakeAsync(() => {
    const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
    store.overrideSelector(Selectors.getUserFacilityIds, [ 'homeplace' ]);
    activatedRoute.params = of({ id: 'contact-1234' });
    activatedRoute.snapshot.params = { id: 'contact-1234' };

    component.ngOnInit();
    flush();

    expect(selectContact.calledOnce).to.be.true;
    expect(selectContact.args[0][0]).to.equal('contact-1234');
    expect(!!component.summaryErrorStack).to.be.false;
  }));

  it(`should not load the user's home place when a search term exists`, fakeAsync(() => {
    const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
    store.overrideSelector(Selectors.getUserFacilityIds, [ 'homeplace' ]);
    store.overrideSelector(Selectors.getFilters, { search: 'text' });
    component.ngOnInit();
    flush();

    expect(selectContact.notCalled).to.be.true;
    expect(!!component.summaryErrorStack).to.be.false;
  }));

  it(`should load the user's home place when a param id not set and no search term exists`, fakeAsync(() => {
    const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
    store.overrideSelector(Selectors.getUserFacilityIds, ['homeplace']);
    store.overrideSelector(Selectors.getFilters, { });
    activatedRoute.params = of({});
    activatedRoute.snapshot.params = {};
    component.ngOnInit();
    flush();

    expect(selectContact.callCount).to.equal(1);
    expect(selectContact.args[0][0]).to.equal('homeplace');
    expect(!!component.summaryErrorStack).to.be.false;
  }));

  it('should unset selected contact when a param id not set and no search term exists', fakeAsync(() => {
    const clearSelectionStub = sinon.stub(ContactsActions.prototype, 'clearSelection');
    store.overrideSelector(Selectors.getFilters, {});
    sinon.resetHistory();

    component.ngOnInit();
    flush();

    expect(globalActions.unsetSelected.calledOnce).to.be.true;
    expect(clearSelectionStub.calledOnce).to.be.true;
    expect(!!component.summaryErrorStack).to.be.false;
  }));

  it('should collect telemetry for the selected search results', fakeAsync(() => {
    // perform search
    const search = 'abc-1234';
    store.overrideSelector(Selectors.getFilters, { search });
    store.refreshState();
    expect(searchTelemetryService.recordContactSearch.callCount).to.equal(0);

    // select contact, collect telemetry
    const contact = { _id: 'contact_id', doc: { case_id: 'abc-1234' } };
    store.overrideSelector(Selectors.getSelectedContact, contact);
    store.refreshState();
    expect(searchTelemetryService.recordContactSearch.callCount).to.equal(1);
    expect(searchTelemetryService.recordContactSearch.getCall(0).args).to.deep.equal([contact.doc, search]);

    // re-select same contact, don't re-collect telemetry
    store.overrideSelector(Selectors.getSelectedContact, contact);
    store.refreshState();
    expect(searchTelemetryService.recordContactSearch.callCount).to.equal(1);

    // select different contact, collect telemetry
    const otherContact = { id_: 'other_contact_id', doc: { not_case_id: 'abc-1234' } };
    store.overrideSelector(Selectors.getSelectedContact, otherContact);
    store.refreshState();
    expect(searchTelemetryService.recordContactSearch.callCount).to.equal(2);
    expect(searchTelemetryService.recordContactSearch.getCall(1).args).to.deep.equal([otherContact.doc, search]);
  }));

  describe('Change feed process', () => {
    let change;

    beforeEach(() => {
      selectedContact.doc = {
        _id: 'districtsdistrict',
        type: CONTACT_TYPES.CLINIC,
        contact: { _id: 'mario' },
        children: { persons: [ ] }
      };
      change = { doc: {} };
    });

    it('should update information when selected contact is updated', () => {
      selectedContact._id = 'load contact';
      const changesFilter = changesService.subscribe.args[0][0].filter;
      const changesCallback = changesService.subscribe.args[0][0].callback;
      const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
      contactChangeFilterService.matchContact.returns(true);
      contactChangeFilterService.isRelevantChange.returns(true);
      contactChangeFilterService.isDeleted.returns(false);

      expect(changesFilter(change)).to.equal(true);
      expect(selectContact.callCount).to.equal(0);

      changesCallback(change);

      expect(contactChangeFilterService.matchContact.callCount).to.equal(1);
      expect(selectContact.callCount).to.equal(1);
      expect(selectContact.args[0][0]).to.equal('load contact');
      expect(!!component.summaryErrorStack).to.be.false;
    });

    it('should redirect to parent when selected contact is deleted', () => {
      selectedContact.doc.parent = { _id: 'parent_id' };
      contactChangeFilterService.matchContact.returns(true);
      contactChangeFilterService.isRelevantChange.returns(true);
      contactChangeFilterService.isDeleted.returns(true);
      const changesCallback = changesService.subscribe.args[0][0].callback;
      const changesFilter = changesService.subscribe.args[0][0].filter;
      store.overrideSelector(Selectors.getSelectedContact, selectedContact);
      store.refreshState();
      fixture.detectChanges();

      expect(changesFilter(change)).to.equal(true);
      changesCallback(change);

      expect(contactChangeFilterService.matchContact.callCount).to.equal(1);
      expect(router.navigate.callCount).to.equal(1);
      expect(router.navigate.args[0]).to.deep.equal([['/contacts', 'parent_id']]);
      expect(!!component.summaryErrorStack).to.be.false;
    });

    it('shoul clear when selected contact is deleted and has no parent', () => {
      const changesCallback = changesService.subscribe.args[0][0].callback;
      const changesFilter = changesService.subscribe.args[0][0].filter;
      contactChangeFilterService.matchContact.returns(true);
      contactChangeFilterService.isRelevantChange.returns(true);
      contactChangeFilterService.isDeleted.returns(true);

      expect(changesFilter(change)).to.equal(true);
      changesCallback(change);
      expect(contactChangeFilterService.matchContact.callCount).to.equal(1);
      expect(router.navigate.callCount).to.equal(1);
      expect(!!component.summaryErrorStack).to.be.false;
    });

    it('should update information when relevant change is received', () => {
      const changesCallback = changesService.subscribe.args[0][0].callback;
      const changesFilter = changesService.subscribe.args[0][0].filter;
      const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
      contactChangeFilterService.isRelevantChange.returns(true);

      expect(changesFilter(change)).to.equal(true);
      expect(selectContact.callCount).to.equal(0);
      changesCallback(change);
      // consulted once by the filter and once by the callback to pick full reload over stats refresh
      expect(contactChangeFilterService.isRelevantChange.callCount).to.equal(2);
      expect(selectContact.callCount).to.equal(1);
      expect(!!component.summaryErrorStack).to.be.false;
    });

    it('does not update information when irrelevant change is received', () => {
      const changesFilter = changesService.subscribe.args[0][0].filter;
      const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
      contactChangeFilterService.isRelevantChange.returns(false);

      expect(changesFilter(change)).to.equal(false);
      expect(selectContact.callCount).to.equal(0);
      expect(contactChangeFilterService.isRelevantChange.callCount).to.equal(1);
      expect(selectContact.callCount).to.equal(0);
      expect(!!component.summaryErrorStack).to.be.false;
    });

    describe('visit report changes', () => {
      const visitReportChange = (visitedContactUuid) => ({
        doc: {
          type: DOC_TYPES.DATA_RECORD,
          form: 'home_visit',
          fields: { visited_contact_uuid: visitedContactUuid },
        },
      });

      beforeEach(() => {
        contactChangeFilterService.isRelevantChange.returns(false);
        selectedContact.children = [
          { type: { id: 'clinic', count_visits: true }, contacts: [ { doc: { _id: 'a-displayed-child' } } ] },
          { type: { id: 'person', person: true }, contacts: [ { doc: { _id: 'a-person-child' } } ] },
        ];
      });

      it('should update information when a visit report to a displayed child is received', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;

        expect(changesFilter(visitReportChange('a-displayed-child'))).to.equal(true);
      });

      it('should update information when a visit report to the selected contact is received', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;

        expect(changesFilter(visitReportChange(selectedContact.doc._id))).to.equal(true);
      });

      it('should ignore visit reports to contacts that are not displayed', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;

        expect(changesFilter(visitReportChange('some-other-contact'))).to.equal(false);
      });

      it('should ignore visit reports to children whose type does not count visits', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;

        expect(changesFilter(visitReportChange('a-person-child'))).to.equal(false);
      });

      it('should ignore non-report docs carrying a visited_contact_uuid field', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;
        const change = {
          doc: {
            type: DOC_TYPES.CONTACT,
            fields: { visited_contact_uuid: 'a-displayed-child' },
          },
        };

        expect(changesFilter(change)).to.equal(false);
      });

      it('should refresh only the visit stats when a visit report to a displayed child is received', () => {
        const changesCallback = changesService.subscribe.args[0][0].callback;
        const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
        const refreshChildrenVisitStats = sinon.stub(ContactsActions.prototype, 'refreshChildrenVisitStats');

        changesCallback(visitReportChange('a-displayed-child'));

        expect(refreshChildrenVisitStats.callCount).to.equal(1);
        expect(selectContact.callCount).to.equal(0);
      });

      it('should reload the profile when a visit report to the selected contact is received', () => {
        const changesCallback = changesService.subscribe.args[0][0].callback;
        const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
        const refreshChildrenVisitStats = sinon.stub(ContactsActions.prototype, 'refreshChildrenVisitStats');

        changesCallback(visitReportChange(selectedContact.doc._id));

        expect(selectContact.callCount).to.equal(1);
        expect(refreshChildrenVisitStats.callCount).to.equal(0);
      });

      it('should refresh the visit stats when a deletion arrives while visit stats are displayed', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;
        const changesCallback = changesService.subscribe.args[0][0].callback;
        const selectContact = sinon.stub(ContactsActions.prototype, 'selectContact');
        const refreshChildrenVisitStats = sinon.stub(ContactsActions.prototype, 'refreshChildrenVisitStats');
        contactChangeFilterService.matchContact.returns(false);
        contactChangeFilterService.isDeleted.returns(true);
        // the deleted doc may have been a visit report: deletions carry no doc content to tell
        const change = { deleted: true, id: 'some-deleted-doc' };

        expect(changesFilter(change)).to.equal(true);
        changesCallback(change);

        expect(refreshChildrenVisitStats.callCount).to.equal(1);
        expect(selectContact.callCount).to.equal(0);
      });

      it('should ignore deletions when no children visit stats are displayed', () => {
        const changesFilter = changesService.subscribe.args[0][0].filter;
        selectedContact.children = [
          { type: { id: 'person', person: true }, contacts: [ { doc: { _id: 'a-person-child' } } ] },
        ];

        expect(changesFilter({ deleted: true, id: 'some-deleted-doc' })).to.equal(false);
      });
    });
  });
  describe('Quick page switches / Null safety', () => {
    it('should not crash if selectedContact is null when updating fast actions', async () => {
      (component as any).selectedContact = null;
      fastActionButtonService.getContactRightSideActions.resetHistory();
      await (component as any).updateFastActions();
      expect(fastActionButtonService.getContactRightSideActions.notCalled).to.be.true;
    });

    it('should not crash if selectedContact.doc is missing when processing contact deletion', () => {
      (component as any).selectedContact = { _id: 'some_id' }; // No .doc property
      contactChangeFilterService.matchContact.returns(true);
      contactChangeFilterService.isDeleted.returns(true);

      const changesCallback = changesService.subscribe.args[0][0].callback;
      changesCallback({ doc: { _id: 'some_id' } });

      expect(router.navigate.notCalled).to.be.true;
    });

    it('should not update contact types if selectedContact is missing', () => {
      (component as any).selectedContact = null;
      contactTypesService.getChildren.resetHistory();

      // Trigger the internal update method
      (component as any).updateContactTypes(null, []);

      expect(contactTypesService.getChildren.notCalled).to.be.true;
    });

    it('should not update fast actions from forms subscription if selectedContact is missing', () => {
      (component as any).selectedContact = null;
      fastActionButtonService.getContactRightSideActions.resetHistory();
      (component as any).updateReportForms(null, []);
      expect(fastActionButtonService.getContactRightSideActions.notCalled).to.be.true;
    });

    it('should not update fast actions from forms subscription if selectedContact.doc is missing', () => {
      (component as any).selectedContact = { _id: 'some_id' }; // No .doc
      fastActionButtonService.getContactRightSideActions.resetHistory();
      (component as any).updateReportForms(null, []);
      expect(fastActionButtonService.getContactRightSideActions.notCalled).to.be.true;
    });
  });

  describe('filterTasks', () => {
    let clock;

    beforeEach(() => {
      clock = sinon.useFakeTimers({ now: moment('2026-09-10').valueOf(), toFake: ['Date'] });
      (component as any).selectedContact = {
        tasks: [
          { _id: 'task-3-days', dueDate: '2026-09-13' },
          { _id: 'task-9-days', dueDate: '2026-09-19' },
          { _id: 'task-30-days', dueDate: '2026-10-10' },
        ],
      };
    });

    afterEach(() => {
      clock.restore();
    });

    it('should only keep tasks due within the selected number of weeks', () => {
      component.filterTasks(1);
      expect(component.filteredTasks.map((task: any) => task._id)).to.deep.equal(['task-3-days']);

      component.filterTasks(2);
      expect(component.filteredTasks.map((task: any) => task._id)).to.deep.equal(['task-3-days', 'task-9-days']);

      component.filterTasks();
      expect(component.filteredTasks.map((task: any) => task._id))
        .to.deep.equal(['task-3-days', 'task-9-days', 'task-30-days']);
    });

    it('should apply the same window when the locale renders Devanagari digits (#11422)', () => {
      const previousLocale = moment.locale();
      moment.locale('ne');
      try {
        component.filterTasks(1);
        expect(component.filteredTasks.map((task: any) => task._id)).to.deep.equal(['task-3-days']);

        component.filterTasks(2);
        expect(component.filteredTasks.map((task: any) => task._id)).to.deep.equal(['task-3-days', 'task-9-days']);
        expect(moment.locale()).to.equal('ne');
      } finally {
        moment.locale(previousLocale);
      }
    });
  });

  describe('collapsible contact summary cards', () => {
    let cardSummary;

    beforeEach(() => {
      cardSummary = {
        cards: [
          { label: 'test-card', fields: [{ label: 'field1', value: 'val1' }] }
        ]
      };
      store.overrideSelector(Selectors.getSelectedContact, {
        ...selectedContact,
        summary: cardSummary
      });
      store.refreshState();
      fixture.detectChanges();
    });

    it('should default to expanded when collapsed is undefined', () => {
      const compiled = fixture.nativeElement;
      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.exist;
      expect(compiled.querySelector('.action-header').getAttribute('aria-expanded')).to.equal('true');
    });

    it('should start collapsed when collapsed: true is set in config', () => {
      cardSummary.cards[0].collapsed = true;
      store.overrideSelector(Selectors.getSelectedContact, {
        ...selectedContact,
        summary: cardSummary
      });
      store.refreshState();
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.not.exist;
      expect(compiled.querySelector('.action-header').getAttribute('aria-expanded')).to.equal('false');
    });

    it('should toggle collapsed state when header is clicked', () => {
      const compiled = fixture.nativeElement;
      const header = compiled.querySelector('.action-header');

      // click to collapse
      header.click();
      fixture.detectChanges();
      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.not.exist;
      expect(compiled.querySelector('.action-header').getAttribute('aria-expanded')).to.equal('false');

      // click to expand
      header.click();
      fixture.detectChanges();
      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.exist;
      expect(compiled.querySelector('.action-header').getAttribute('aria-expanded')).to.equal('true');
    });

    it('should reset collapsed state when selected contact changes', () => {
      const compiled = fixture.nativeElement;
      const header = compiled.querySelector('.card.compact-card .action-header');

      // collapse the card
      header.click();
      fixture.detectChanges();
      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.not.exist;

      // change selected contact - new object resets state
      store.overrideSelector(Selectors.getSelectedContact, {
        ...selectedContact,
        _id: 'new-contact',
        summary: cardSummary
      });
      store.refreshState();
      fixture.detectChanges();

      expect(compiled.querySelector('.card.compact-card .row.flex.grid')).to.exist;
    });
  }); 
});
